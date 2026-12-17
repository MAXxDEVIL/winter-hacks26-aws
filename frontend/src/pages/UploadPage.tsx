import { useEffect, useMemo, useRef, useState } from 'react'
import { ZodError } from 'zod'
import { useNavigate } from 'react-router'
import { BrutalButton } from '../components/ui/BrutalButton'
import { BrutalCard } from '../components/ui/BrutalCard'
import { ErrorPanel } from '../components/ui/ErrorPanel'
import { isMockApiEnabled } from '../lib/api'
import { env } from '../lib/env'
import { runUploadFlow, validateVideoFile } from '../features/upload/uploadFlow'
import type { UploadProgress } from '../features/upload/uploadFlow'

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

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
  const previewUrl = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<UploadProgress | null>(null)

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    },
    [previewUrl],
  )

  function pickFile(next: File | null) {
    setError(null)
    setProgress(null)
    setDuration(null)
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

  async function submit() {
    if (!file || busy) return
    setBusy(true)
    setError(null)
    try {
      const jobId = await runUploadFlow(file, setProgress)
      await navigate(`/jobs/${jobId}`)
    } catch (cause) {
      setError(
        cause instanceof Error && !(cause instanceof ZodError)
          ? cause.message
          : 'Upload failed. Check your connection and try again.',
      )
      setProgress(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="upload-page">
      <p className="eyebrow">YOUR FOOTAGE, YOUR RECIPE</p>
      <h1>Video upload</h1>
      <p className="intro-copy">
        Choose a cooking video. We upload it and start recipe extraction.
      </p>

      {isMockApiEnabled() && (
        <p className="mock-note" role="status">
          Mock mode is on. No real video is analyzed.
        </p>
      )}

      <BrutalCard className="upload-card">
        <div className="field">
          <label htmlFor="video-file">Video file</label>
          <p id="video-file-hint">
            MP4 works best. Max {env.VITE_MAX_UPLOAD_MB} MB.
          </p>
          <input
            ref={inputRef}
            id="video-file"
            className="brutal-input"
            type="file"
            accept="video/*"
            aria-describedby="video-file-hint"
            aria-invalid={error ? true : undefined}
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
            disabled={busy}
          />
        </div>

        {file && previewUrl && (
          <div className="selected-video">
            <video
              className="video-preview"
              controls
              preload="metadata"
              src={previewUrl}
              onLoadedMetadata={(event) =>
                setDuration(event.currentTarget.duration || null)
              }
            >
              <track kind="captions" />
            </video>
            <dl className="file-meta">
              <div>
                <dt>File</dt>
                <dd>{file.name}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{formatBytes(file.size)}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>
                  {duration ? `${Math.round(duration)} sec` : 'Loading...'}
                </dd>
              </div>
            </dl>
          </div>
        )}

        <div className="upload-actions">
          {file && (
            <BrutalButton
              variant="secondary"
              onClick={() => {
                pickFile(null)
                if (inputRef.current) inputRef.current.value = ''
              }}
              disabled={busy}
            >
              Remove video
            </BrutalButton>
          )}
          <BrutalButton onClick={() => void submit()} disabled={!file || busy}>
            {busy ? 'Uploading...' : 'Generate recipe'}
          </BrutalButton>
        </div>

        <div className="upload-progress" aria-live="polite">
          <p>{progressLabel(progress)}</p>
          {progress?.phase === 'uploading' && (
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuenow={progress.percent ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="progress-fill"
                style={{ width: `${progress.percent ?? 0}%` }}
              />
            </div>
          )}
        </div>
      </BrutalCard>

      {error && (
        <ErrorPanel
          title="Cannot use this file"
          message={error}
          onRetry={() => inputRef.current?.click()}
        />
      )}
    </section>
  )
}
