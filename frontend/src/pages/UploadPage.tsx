import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { AlertCircleIcon } from 'lucide-react'
import { ZodError } from 'zod'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { isMockApiEnabled } from '../lib/api'
import { ApiError } from '../lib/api/client'
import {
  needsCompression,
  runUploadFlow,
  validateVideoFile,
  validateVideoMeta,
} from '../features/upload/uploadFlow'
import type { UploadProgress } from '../features/upload/uploadFlow'
import type { CompressionProgress } from '../lib/media/compressVideo'
import {
  formatBytes,
  formatDuration,
  MAX_DURATION_SECONDS,
  MAX_UPLOAD_BYTES,
} from '../lib/media/limits'
import { readVideoMeta } from '../lib/media/videoMeta'
import {
  MAX_RECORDING_SECONDS,
  TARGET_RECORDING_AUDIO_BITS,
  TARGET_RECORDING_VIDEO_BITS,
  canRecordVideo,
  pickRecordingMimeType,
  recordingFileExtension,
  startCameraStream,
  stopStream,
} from '../lib/media/recording'

function progressLabel(progress: UploadProgress | null): string {
  if (!progress) return 'Ready to upload.'
  if (progress.phase === 'presign') return 'Preparing upload...'
  if (progress.phase === 'uploading') {
    return `Uploading video... ${progress.percent ?? 0}%`
  }
  if (progress.phase === 'creating-job') return 'Starting recipe job...'
  return 'Upload complete.'
}

type RecordState = 'idle' | 'recording' | 'paused' | 'preview'

export default function UploadPage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const liveVideoRef = useRef<HTMLVideoElement | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const startedAtRef = useRef<number>(0)
  const elapsedBeforePauseRef = useRef<number>(0)

  const [mode, setMode] = useState<'upload' | 'record'>('upload')
  const [recordState, setRecordState] = useState<RecordState>('idle')
  const [elapsedSec, setElapsedSec] = useState(0)
  const [cameraReady, setCameraReady] = useState(false)
  const [recordError, setRecordError] = useState<string | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [readingMeta, setReadingMeta] = useState(false)
  const [confirmReady, setConfirmReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const [remainingUploads, setRemainingUploads] = useState<number | null>(null)

  const [compression, setCompression] = useState<CompressionProgress | null>(
    null,
  )
  const [compressing, setCompressing] = useState(false)
  const [compressionSupported, setCompressionSupported] = useState<
    boolean | null
  >(null)
  const [compressionSupportReason, setCompressionSupportReason] = useState<
    string | null
  >(null)

  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  )

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    let active = true
    void import('../lib/media/compressVideo')
      .then(({ canCompressInBrowser }) => canCompressInBrowser())
      .then((result) => {
        if (!active) return
        setCompressionSupported(result.ok)
        setCompressionSupportReason(result.reason ?? null)
      })
      .catch(() => {
        if (!active) return
        setCompressionSupported(false)
        setCompressionSupportReason(
          'Could not check browser compression support.',
        )
      })
    return () => {
      active = false
    }
  }, [])

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  function stopCamera() {
    stopStream(streamRef.current)
    streamRef.current = null
    if (liveVideoRef.current) liveVideoRef.current.srcObject = null
    setCameraReady(false)
  }

  function resetCompression() {
    abortRef.current?.abort()
    abortRef.current = null
    setCompression(null)
    setCompressing(false)
  }

  function clearSelection() {
    resetCompression()
    setFile(null)
    setSourceFile(null)
    setDuration(null)
    setMetaError(null)
    setConfirmReady(false)
    setProgress(null)
    setError(null)
    setReadingMeta(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  function resetRecording(keepError = false) {
    clearTimer()
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        /* ignore */
      }
    }
    mediaRecorderRef.current = null
    chunksRef.current = []
    stopCamera()
    setRecordState('idle')
    setElapsedSec(0)
    elapsedBeforePauseRef.current = 0
    startedAtRef.current = 0
    if (!keepError) setRecordError(null)
  }

  useEffect(() => {
    return () => {
      clearTimer()
      abortRef.current?.abort()
      const recorder = mediaRecorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          /* ignore */
        }
      }
      stopStream(streamRef.current)
    }
  }, [])

  function pickFile(next: File | null) {
    resetCompression()
    setError(null)
    setProgress(null)
    setDuration(null)
    setMetaError(null)
    setConfirmReady(false)
    setSourceFile(next)
    if (!next) {
      setFile(null)
      return
    }
    const problem = validateVideoFile(next)
    if (problem) {
      setFile(null)
      setError(problem)
      return
    }
    setFile(next)
  }

  async function handleLoadedMetadata(target: HTMLVideoElement) {
    const nextDuration = Number.isFinite(target.duration)
      ? target.duration
      : null
    setDuration(nextDuration)
    if (!file) return
    setReadingMeta(true)
    try {
      const meta = await readVideoMeta(file)
      const problem = validateVideoMeta(file, meta)
      if (problem) {
        setMetaError(problem)
        setConfirmReady(false)
      } else {
        setMetaError(null)
      }
    } catch (cause) {
      setMetaError(
        cause instanceof Error
          ? cause.message
          : 'Could not read video metadata.',
      )
      setConfirmReady(false)
    } finally {
      setReadingMeta(false)
    }
  }

  async function handleCompress() {
    if (!file || compressing || busy) return
    if (compressionSupported === false) {
      setError(
        compressionSupportReason ??
          'Compression is not supported in this browser.',
      )
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setCompressing(true)
    setError(null)
    setConfirmReady(false)
    setCompression({
      phase: 'checking',
      percent: null,
      message: 'Checking video...',
    })
    try {
      const { compressVideoFile } = await import('../lib/media/compressVideo')
      const result = await compressVideoFile(file, {
        signal: controller.signal,
        onProgress: setCompression,
      })
      setFile(result.file)
      setCompression({
        phase: 'done',
        percent: 100,
        message: result.skipped
          ? (result.reason ?? 'No compression needed.')
          : `Compressed ${formatBytes(result.originalBytes)} → ${formatBytes(result.outputBytes)}.`,
      })
      setDuration(null)
      setMetaError(null)
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'Compression failed.'
      if (message === 'Compression canceled.') {
        setCompression({ phase: 'canceled', percent: null, message })
      } else {
        setError(message)
        setCompression(null)
      }
    } finally {
      setCompressing(false)
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  async function setupCamera() {
    setRecordError(null)
    const support = canRecordVideo()
    if (!support.ok) {
      setRecordError(support.reason ?? 'Recording is not supported.')
      return
    }
    try {
      stopCamera()
      const stream = await startCameraStream()
      streamRef.current = stream
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream
        await liveVideoRef.current.play().catch(() => undefined)
      }
      setCameraReady(true)
    } catch (cause) {
      stopCamera()
      const name = cause instanceof DOMException ? cause.name : ''
      if (name === 'NotAllowedError')
        setRecordError('Camera/microphone permission was denied.')
      else if (name === 'NotFoundError')
        setRecordError('No camera or microphone was found.')
      else
        setRecordError(
          cause instanceof Error ? cause.message : 'Could not start camera.',
        )
    }
  }

  function startRecording() {
    if (!streamRef.current) {
      setRecordError('Start the camera first.')
      return
    }
    if (typeof MediaRecorder === 'undefined') {
      setRecordError('MediaRecorder is not supported in this browser.')
      return
    }
    setRecordError(null)
    setError(null)
    clearSelection()
    chunksRef.current = []
    const mimeType = pickRecordingMimeType()
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(streamRef.current, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: TARGET_RECORDING_VIDEO_BITS,
        audioBitsPerSecond: TARGET_RECORDING_AUDIO_BITS,
      })
    } catch (cause) {
      setRecordError(
        cause instanceof Error ? cause.message : 'Could not start recording.',
      )
      return
    }
    mediaRecorderRef.current = recorder
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onerror = () => {
      setRecordError('Recording failed. Try again.')
      clearTimer()
      setRecordState('idle')
    }
    recorder.onstop = () => {
      clearTimer()
      const finalElapsed = Math.min(
        MAX_RECORDING_SECONDS,
        elapsedBeforePauseRef.current +
          (startedAtRef.current
            ? (Date.now() - startedAtRef.current) / 1000
            : 0),
      )
      const actualMime = recorder.mimeType || mimeType || 'video/webm'
      const blob = new Blob(chunksRef.current, { type: actualMime })
      chunksRef.current = []
      stopCamera()
      if (blob.size === 0) {
        setRecordError('Recording produced no video. Try again.')
        setRecordState('idle')
        return
      }
      const ext = recordingFileExtension(actualMime)
      const recorded = new File(
        [blob],
        `chopframe-recording-${Date.now()}.${ext}`,
        { type: actualMime, lastModified: Date.now() },
      )
      setFile(recorded)
      setSourceFile(recorded)
      setDuration(finalElapsed)
      setRecordState('preview')
      setElapsedSec(Math.round(finalElapsed))
      elapsedBeforePauseRef.current = 0
      startedAtRef.current = 0
    }

    elapsedBeforePauseRef.current = 0
    startedAtRef.current = Date.now()
    setElapsedSec(0)
    setRecordState('recording')
    recorder.start(250)

    clearTimer()
    timerRef.current = window.setInterval(() => {
      const next = Math.min(
        MAX_RECORDING_SECONDS,
        elapsedBeforePauseRef.current +
          (Date.now() - startedAtRef.current) / 1000,
      )
      setElapsedSec(Math.floor(next))
      if (next >= MAX_RECORDING_SECONDS) {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop()
          } catch {
            /* ignore */
          }
        }
      }
    }, 250)
  }

  function pauseRecording() {
    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state !== 'recording') return
    elapsedBeforePauseRef.current = Math.min(
      MAX_RECORDING_SECONDS,
      elapsedBeforePauseRef.current +
        (Date.now() - startedAtRef.current) / 1000,
    )
    startedAtRef.current = 0
    try {
      recorder.pause()
    } catch {
      return
    }
    clearTimer()
    setElapsedSec(Math.floor(elapsedBeforePauseRef.current))
    setRecordState('paused')
  }

  function resumeRecording() {
    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state !== 'paused') return
    try {
      recorder.resume()
    } catch {
      return
    }
    startedAtRef.current = Date.now()
    setRecordState('recording')
    clearTimer()
    timerRef.current = window.setInterval(() => {
      const next = Math.min(
        MAX_RECORDING_SECONDS,
        elapsedBeforePauseRef.current +
          (Date.now() - startedAtRef.current) / 1000,
      )
      setElapsedSec(Math.floor(next))
      if (next >= MAX_RECORDING_SECONDS && recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          /* ignore */
        }
      }
    }, 250)
  }

  function stopRecording() {
    const recorder = mediaRecorderRef.current
    if (!recorder || recorder.state === 'inactive') return
    if (recorder.state === 'recording') {
      elapsedBeforePauseRef.current = Math.min(
        MAX_RECORDING_SECONDS,
        elapsedBeforePauseRef.current +
          (Date.now() - startedAtRef.current) / 1000,
      )
      startedAtRef.current = 0
    }
    clearTimer()
    try {
      recorder.stop()
    } catch {
      /* ignore */
    }
  }

  function retakeRecording() {
    clearSelection()
    resetRecording()
    void setupCamera()
  }

  async function submit() {
    if (!file || busy || readingMeta || compressing) return
    const problem = validateVideoFile(file)
    if (problem) {
      setError(problem)
      return
    }
    if (duration) {
      const metaProblem = validateVideoMeta(file, {
        durationSec: duration,
        width: 0,
        height: 0,
      })
      if (metaProblem) {
        setError(metaProblem)
        return
      }
    }
    if (needsCompression(file)) {
      setError(
        `File is ${formatBytes(file.size)}. Compress it to ${formatBytes(MAX_UPLOAD_BYTES)} or less before uploading.`,
      )
      return
    }
    if (!confirmReady) {
      setConfirmReady(true)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await runUploadFlow(file, setProgress)
      if (typeof result.remainingUploads === 'number') {
        setRemainingUploads(result.remainingUploads)
      }
      navigate(`/jobs/${result.jobId}`)
    } catch (cause) {
      if (cause instanceof ApiError) {
        if (typeof cause.remainingUploads === 'number') {
          setRemainingUploads(cause.remainingUploads)
        }
        setError(cause.message)
      } else {
        setError(
          cause instanceof Error && !(cause instanceof ZodError)
            ? cause.message
            : 'Upload failed. Check your connection and try again.',
        )
      }
      setProgress(null)
      setConfirmReady(false)
    } finally {
      setBusy(false)
    }
  }

  const mock = isMockApiEnabled()
  const mustCompress = file ? needsCompression(file) : false
  const canSubmit =
    !!file &&
    !busy &&
    !readingMeta &&
    !compressing &&
    !metaError &&
    !mustCompress &&
    recordState !== 'recording' &&
    recordState !== 'paused'
  const recordingSupport = canRecordVideo()

  return (
    <section className="max-w-[800px] space-y-6">
      <div>
        <p className="eyebrow">YOUR FOOTAGE, YOUR RECIPE</p>
        <h1>Video upload</h1>
        <p className="intro-copy">
          Choose or record a cooking video. We upload it and start recipe
          extraction.
        </p>
        {remainingUploads !== null && (
          <p className="text-sm font-base">
            Daily uploads remaining: {remainingUploads}
          </p>
        )}
      </div>

      {mock && (
        <Alert>
          <AlertCircleIcon />
          <AlertTitle>Mock mode is on</AlertTitle>
          <AlertDescription>
            Upload uses a local mock API. No real video leaves this browser.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {mode === 'upload' ? 'Choose a video' : 'Record a video'}
          </CardTitle>
          <CardDescription>
            MP4/MOV/WebM. Max {formatDuration(MAX_DURATION_SECONDS)}. Max{' '}
            {formatBytes(MAX_UPLOAD_BYTES)} after compression.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant={mode === 'upload' ? 'default' : 'neutral'}
              onClick={() => {
                setMode('upload')
                resetRecording()
              }}
              disabled={
                busy ||
                compressing ||
                recordState === 'recording' ||
                recordState === 'paused'
              }
            >
              Upload file
            </Button>
            <Button
              type="button"
              variant={mode === 'record' ? 'default' : 'neutral'}
              onClick={() => {
                setMode('record')
                clearSelection()
                setError(null)
              }}
              disabled={
                busy ||
                compressing ||
                recordState === 'recording' ||
                recordState === 'paused'
              }
            >
              Record video
            </Button>
          </div>

          {mode === 'upload' && (
            <div className="space-y-2">
              <Label htmlFor="video-file">Video file</Label>
              <Input
                id="video-file"
                ref={inputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/*"
                aria-invalid={error || metaError ? true : undefined}
                onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
                disabled={busy || compressing}
              />
            </div>
          )}

          {mode === 'record' && (
            <div className="space-y-3 border-2 border-border bg-secondary-background p-3 shadow-shadow">
              {!recordingSupport.ok && (
                <Alert variant="destructive">
                  <AlertCircleIcon />
                  <AlertTitle>Recording unavailable</AlertTitle>
                  <AlertDescription>{recordingSupport.reason}</AlertDescription>
                </Alert>
              )}

              {recordState !== 'preview' && (
                <video
                  ref={liveVideoRef}
                  className="w-full max-h-[360px] bg-black"
                  autoPlay
                  muted
                  playsInline
                />
              )}

              <div className="flex flex-wrap items-center gap-3 text-sm font-base">
                <span className="font-heading">Timer:</span>
                <span aria-live="polite">
                  {formatDuration(elapsedSec)} /{' '}
                  {formatDuration(MAX_RECORDING_SECONDS)}
                </span>
                <span className="text-foreground/70">
                  {recordState === 'recording'
                    ? 'Recording…'
                    : recordState === 'paused'
                      ? 'Paused'
                      : recordState === 'preview'
                        ? 'Preview ready'
                        : cameraReady
                          ? 'Camera ready'
                          : 'Camera off'}
                </span>
              </div>

              {recordError && (
                <Alert variant="destructive">
                  <AlertCircleIcon />
                  <AlertTitle>Recording problem</AlertTitle>
                  <AlertDescription>{recordError}</AlertDescription>
                </Alert>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                {recordState === 'idle' && (
                  <Button
                    type="button"
                    variant="neutral"
                    onClick={() => void setupCamera()}
                    disabled={busy || compressing || !recordingSupport.ok}
                  >
                    {cameraReady ? 'Restart camera' : 'Start camera'}
                  </Button>
                )}
                {recordState === 'idle' && cameraReady && (
                  <Button
                    type="button"
                    onClick={startRecording}
                    disabled={busy || compressing}
                  >
                    Start recording
                  </Button>
                )}
                {recordState === 'recording' && (
                  <>
                    <Button
                      type="button"
                      variant="neutral"
                      onClick={pauseRecording}
                    >
                      Pause
                    </Button>
                    <Button type="button" onClick={stopRecording}>
                      Stop
                    </Button>
                  </>
                )}
                {recordState === 'paused' && (
                  <>
                    <Button
                      type="button"
                      variant="neutral"
                      onClick={resumeRecording}
                    >
                      Resume
                    </Button>
                    <Button type="button" onClick={stopRecording}>
                      Stop
                    </Button>
                  </>
                )}
                {recordState === 'preview' && (
                  <Button
                    type="button"
                    variant="neutral"
                    onClick={retakeRecording}
                    disabled={busy || compressing}
                  >
                    Retake
                  </Button>
                )}
              </div>

              <p className="text-xs text-foreground/70">
                Recording auto-stops at 4:00. Recorded video stays local until
                you confirm upload.
              </p>
            </div>
          )}

          {file && previewUrl && (
            <div className="border-2 border-border bg-secondary-background p-3 shadow-shadow space-y-3">
              <video
                className="w-full max-h-[360px] bg-black"
                controls
                playsInline
                preload="metadata"
                src={previewUrl}
                onLoadedMetadata={(event) => {
                  void handleLoadedMetadata(event.currentTarget)
                }}
              />
              <dl className="grid gap-1 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-heading">File</dt>
                  <dd className="break-all">{file.name}</dd>
                </div>
                <div>
                  <dt className="font-heading">Size</dt>
                  <dd>
                    {formatBytes(file.size)}
                    {sourceFile && sourceFile !== file ? (
                      <span className="text-foreground/70">
                        {' '}
                        (from {formatBytes(sourceFile.size)})
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="font-heading">Type</dt>
                  <dd>{file.type || 'unknown'}</dd>
                </div>
                <div>
                  <dt className="font-heading">Duration</dt>
                  <dd>{duration ? formatDuration(duration) : 'Loading...'}</dd>
                </div>
              </dl>
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Upload problem</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {metaError && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Video does not meet limits</AlertTitle>
              <AlertDescription>{metaError}</AlertDescription>
            </Alert>
          )}

          {mustCompress && !metaError && (
            <Alert>
              <AlertCircleIcon />
              <AlertTitle>Compression needed</AlertTitle>
              <AlertDescription>
                This file is {formatBytes(file?.size ?? 0)}. Compress it to{' '}
                {formatBytes(MAX_UPLOAD_BYTES)} or less before upload.
              </AlertDescription>
            </Alert>
          )}

          {compression && (
            <div className="space-y-2" aria-live="polite">
              <p className="text-sm font-base">{compression.message}</p>
              {compression.percent !== null && (
                <Progress value={compression.percent} />
              )}
            </div>
          )}

          {compressionSupported === false && mustCompress && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Compression unavailable</AlertTitle>
              <AlertDescription>
                {compressionSupportReason ??
                  'This browser cannot compress video here.'}{' '}
                Use a smaller/shorter file or a supported browser.
              </AlertDescription>
            </Alert>
          )}

          {confirmReady && !metaError && !mustCompress && file && !busy && (
            <Alert>
              <AlertCircleIcon />
              <AlertTitle>Ready to upload</AlertTitle>
              <AlertDescription>
                This will upload {file.name} ({formatBytes(file.size)}). Click
                “Upload video” to continue.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {file && (
              <Button
                variant="neutral"
                onClick={() => {
                  clearSelection()
                  if (mode === 'record') resetRecording()
                }}
                disabled={busy || compressing}
              >
                Remove video
              </Button>
            )}
            {mustCompress && (
              <Button
                variant="neutral"
                onClick={() => void handleCompress()}
                disabled={
                  !file || busy || compressing || compressionSupported === false
                }
              >
                {compressing ? 'Compressing...' : 'Compress video'}
              </Button>
            )}
            {compressing && (
              <Button
                variant="neutral"
                onClick={() => abortRef.current?.abort()}
              >
                Cancel compression
              </Button>
            )}
            <Button onClick={() => void submit()} disabled={!canSubmit}>
              {busy
                ? 'Uploading...'
                : confirmReady
                  ? 'Upload video'
                  : 'Continue'}
            </Button>
          </div>

          <div aria-live="polite" className="space-y-2">
            <p className="text-sm font-base">
              {readingMeta ? 'Checking video...' : progressLabel(progress)}
            </p>
            {progress?.phase === 'uploading' && progress.percent !== null && (
              <Progress value={progress.percent} />
            )}
          </div>
        </CardContent>
      </Card>

      <p className="text-sm text-foreground/80">
        Do not upload private or sensitive video. Demo app; generated recipes
        may be wrong.
      </p>
    </section>
  )
}
