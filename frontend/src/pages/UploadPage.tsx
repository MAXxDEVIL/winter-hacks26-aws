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
import {
  runUploadFlow,
  validateVideoFile,
  validateVideoMeta,
} from '../features/upload/uploadFlow'
import type { UploadProgress } from '../features/upload/uploadFlow'
import { ApiError } from '../lib/api/client'
import { readVideoMeta } from '../lib/media/videoMeta'
import {
  formatBytes,
  formatDuration,
  MAX_DURATION_SECONDS,
  MAX_UPLOAD_BYTES,
} from '../lib/media/limits'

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
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [duration, setDuration] = useState<number | null>(null)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [readingMeta, setReadingMeta] = useState(false)
  const [confirmReady, setConfirmReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)
  const [remainingUploads, setRemainingUploads] = useState<number | null>(null)
  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  )

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    },
    [previewUrl],
  )

  function clearSelection() {
    setFile(null)
    setDuration(null)
    setMetaError(null)
    setConfirmReady(false)
    setProgress(null)
    setError(null)
    setReadingMeta(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  function pickFile(next: File | null) {
    setError(null)
    setProgress(null)
    setDuration(null)
    setMetaError(null)
    setConfirmReady(false)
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

  async function submit() {
    if (!file || busy || readingMeta) return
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

  return (
    <section className="max-w-4xl space-y-6">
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

      {isMockApiEnabled() && (
        <Alert>
          <AlertCircleIcon />
          <AlertTitle>Mock mode is on</AlertTitle>
          <AlertDescription>No real video is analyzed.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Cooking video</CardTitle>
          <CardDescription>
            MP4/MOV/WebM. Max {formatDuration(MAX_DURATION_SECONDS)}. Max{' '}
            {formatBytes(MAX_UPLOAD_BYTES)} after compression.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-2">
            <Label htmlFor="video-file">Video file</Label>
            <Input
              ref={inputRef}
              id="video-file"
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/*"
              aria-invalid={error || metaError ? true : undefined}
              onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              disabled={busy}
            />
          </div>

          {file && previewUrl && (
            <div className="space-y-4">
              <video
                className="w-full max-h-[56vh] border-2 border-border bg-black"
                controls
                preload="metadata"
                src={previewUrl}
                onLoadedMetadata={(event) => {
                  void handleLoadedMetadata(event.currentTarget)
                }}
              >
                <track kind="captions" />
              </video>
              <dl className="grid gap-2 text-sm">
                <div className="grid grid-cols-[90px_1fr] gap-2">
                  <dt className="font-heading">File</dt>
                  <dd className="break-words">{file.name}</dd>
                </div>
                <div className="grid grid-cols-[90px_1fr] gap-2">
                  <dt className="font-heading">Size</dt>
                  <dd>{formatBytes(file.size)}</dd>
                </div>
                <div className="grid grid-cols-[90px_1fr] gap-2">
                  <dt className="font-heading">Duration</dt>
                  <dd>{duration ? formatDuration(duration) : 'Loading...'}</dd>
                </div>
              </dl>
            </div>
          )}

          {metaError && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>Video does not meet limits</AlertTitle>
              <AlertDescription>{metaError}</AlertDescription>
            </Alert>
          )}

          {confirmReady && !metaError && file && !busy && (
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
                disabled={busy}
              >
                Remove video
              </Button>
            )}
            <Button
              onClick={() => void submit()}
              disabled={!file || busy || readingMeta || !!metaError}
            >
              {busy
                ? 'Uploading...'
                : confirmReady
                  ? 'Upload video'
                  : 'Continue'}
            </Button>
          </div>

          <div className="space-y-2" aria-live="polite">
            <p className="text-sm font-base">
              {readingMeta ? 'Checking video...' : progressLabel(progress)}
            </p>
            {progress?.phase === 'uploading' && (
              <Progress
                value={progress.percent ?? 0}
                aria-label="Upload progress"
              />
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Upload problem</AlertTitle>
          <AlertDescription>
            <p>{error}</p>
            <Button
              variant="neutral"
              size="sm"
              className="mt-3"
              onClick={() => inputRef.current?.click()}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </section>
  )
}
