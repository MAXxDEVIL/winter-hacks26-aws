import { createJob, presignUpload, uploadToSignedUrl } from '../../lib/api'
import { getGuestId } from '../../lib/storage/guestId'
import { saveHistory } from '../../lib/storage/history'
import {
  formatBytes,
  formatDuration,
  MAX_DURATION_SECONDS,
  MAX_INPUT_BYTES,
  MAX_UPLOAD_BYTES,
} from '../../lib/media/limits'
import type { VideoMeta } from '../../lib/media/videoMeta'

export type UploadProgress = {
  phase: 'presign' | 'uploading' | 'creating-job' | 'done'
  percent: number | null
}

export type UploadResult = {
  jobId: string
  remainingUploads?: number
}

const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
])

export function validateVideoFile(file: File): string | null {
  if (!file.type.startsWith('video/')) {
    return 'Choose a video file.'
  }
  if (file.type && !ALLOWED_VIDEO_TYPES.has(file.type)) {
    return 'Unsupported video format. Use MP4, MOV, or WebM.'
  }
  if (file.size === 0) {
    return 'File is empty. Choose a video with content.'
  }
  if (file.size > MAX_INPUT_BYTES) {
    return `File is too large to process in the browser. Maximum input size is ${formatBytes(MAX_INPUT_BYTES)}.`
  }
  return null
}

export function validateVideoMeta(
  file: File,
  meta: VideoMeta | null,
): string | null {
  if (!meta) return null
  if (!Number.isFinite(meta.durationSec) || meta.durationSec <= 0) {
    return 'Could not read video duration. Try a different file.'
  }
  if (meta.durationSec > MAX_DURATION_SECONDS) {
    return `Video is too long (${formatDuration(meta.durationSec)}). Maximum duration is ${formatDuration(MAX_DURATION_SECONDS)}.`
  }
  if (file.size > MAX_INPUT_BYTES) {
    return `File is too large to process in the browser. Maximum input size is ${formatBytes(MAX_INPUT_BYTES)}.`
  }
  return null
}

export function needsCompression(file: File): boolean {
  return file.size > MAX_UPLOAD_BYTES
}

export function validateReadyForUpload(
  file: File,
  meta: VideoMeta | null,
): string | null {
  const base = validateVideoFile(file) ?? validateVideoMeta(file, meta)
  if (base) return base
  if (file.size > MAX_UPLOAD_BYTES) {
    return `File is ${formatBytes(file.size)}. Compress it to ${formatBytes(MAX_UPLOAD_BYTES)} or less before uploading.`
  }
  return null
}

export async function runUploadFlow(
  file: File,
  onProgress: (progress: UploadProgress) => void,
): Promise<UploadResult> {
  const guestId = getGuestId()
  const startedAt = new Date().toISOString()
  onProgress({ phase: 'presign', percent: null })
  const presign = await presignUpload({
    filename: file.name,
    contentType: file.type || 'video/mp4',
    sizeBytes: file.size,
  })

  const baseRecord = {
    jobId: presign.jobId,
    jobAccessToken: presign.jobId,
    title: file.name.replace(/\.[^.]+$/, '') || 'Untitled recipe',
    createdAt: startedAt,
    videoName: file.name,
    sizeBytes: file.size,
  }

  await saveHistory({
    ...baseRecord,
    updatedAt: startedAt,
    status: 'uploading',
  })

  try {
    onProgress({ phase: 'uploading', percent: 0 })
    await uploadToSignedUrl(
      presign.uploadUrl,
      file,
      file.type || 'video/mp4',
      presign.requiredHeaders,
      (percent) => onProgress({ phase: 'uploading', percent }),
    )

    onProgress({ phase: 'creating-job', percent: null })
    await createJob({
      jobId: presign.jobId,
      objectKey: presign.objectKey,
      originalFilename: file.name,
      contentType: file.type || 'video/mp4',
    })
    await saveHistory({
      ...baseRecord,
      updatedAt: new Date().toISOString(),
      status: 'processing',
    })

    onProgress({ phase: 'done', percent: 100 })
    void guestId
    return { jobId: presign.jobId, remainingUploads: presign.remainingUploads }
  } catch (error) {
    await saveHistory({
      ...baseRecord,
      updatedAt: new Date().toISOString(),
      status: 'failed',
      error: error instanceof Error ? error.message : 'Upload failed.',
    })
    throw error
  }
}
