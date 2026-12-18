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
import {
  canCompressInBrowser,
  compressVideoFile,
} from '../lib/media/compressVideo'
import type { CompressionProgress } from '../lib/media/compressVideo'
import {
  formatBytes,
  formatDuration,
  MAX_DURATION_SECONDS,
  MAX_UPLOAD_BYTES,
} from '../lib/media/limits'
import { readVideoMeta } from '../lib/media/videoMeta'

function progressLabel(progress: UploadProgress | null): string {
  if (!progress) return 'Ready to upload.'
  if (progress.phase === 'presign') return 'Preparing upload...'
  if (progress.phase === 'uploading') {
    return `Uploading video... ${progress.percent ?? 0}%`
  }
  if (progress.phase === 'creating-job') return 'Starting recipe job...'
  return 'Upload complete.'
}

export default function UploadPage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)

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
    void canCompressInBrowser()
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
      // Re-read duration for compressed file metadata state.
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
      await navigate(`/jobs/${result.jobId}`)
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
    !mustCompress

  return (
    <section className="max-w-[800px] space-y-6">
      <div>
        <p className="eyebrow">YOUR FOOTAGE, YOUR RECIPE</p>
        <h1>Video upload</h1>
        <p className="intro-copy">
          Choose a cooking video. We upload it and start recipe extraction.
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
          <CardTitle>Choose a video</CardTitle>
          <CardDescription>
            MP4/MOV/WebM. Max {formatDuration(MAX_DURATION_SECONDS)}. Max{' '}
            {formatBytes(MAX_UPLOAD_BYTES)} after compression.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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
                onClick={clearSelection}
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
