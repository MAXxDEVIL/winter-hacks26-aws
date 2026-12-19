import { presignUpload, uploadToSignedUrl } from '../../lib/api'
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
  phase: 'presign' | 'uploading' | 'done'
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
  return (
    file.size > MAX_UPLOAD_BYTES ||
    !['video/mp4', 'video/webm'].includes(file.type)
  )
}

export function validateReadyForUpload(
  file: File,
  meta: VideoMeta | null,
): string | null {
  const base = validateVideoFile(file) ?? validateVideoMeta(file, meta)
  if (base) return base
  if (!meta) return 'Wait for the video duration before uploading.'
  if (!['video/mp4', 'video/webm'].includes(file.type))
    return 'Convert this video to MP4 before uploading.'
  if (file.size > MAX_UPLOAD_BYTES) {
    return `File is ${formatBytes(file.size)}. Compress it to ${formatBytes(MAX_UPLOAD_BYTES)} or less before uploading.`
  }
  return null
}

// Retrying the same selected file must not reserve another daily slot.
const requestIds = new WeakMap<File, string>()

export async function runUploadFlow(
  file: File,
  onProgress: (progress: UploadProgress) => void,
  durationSec: number,
  source: 'upload' | 'recording',
): Promise<UploadResult> {
  const problem = validateReadyForUpload(file, {
    durationSec,
    width: 0,
    height: 0,
  })
  if (problem) throw new Error(problem)
  const contentType = file.type === 'video/webm' ? 'video/webm' : 'video/mp4'
  const requestId = requestIds.get(file) ?? crypto.randomUUID()
  requestIds.set(file, requestId)
  const guestId = getGuestId()
  const startedAt = new Date().toISOString()
  onProgress({ phase: 'presign', percent: null })
  const presign = await presignUpload({
    filename: `video.${contentType.slice(6)}`,
    content_type: contentType,
    size_bytes: file.size,
    duration_seconds: durationSec,
    browser_id: guestId,
    source,
    idempotency_key: requestId,
  })

  const baseRecord = {
    jobId: presign.jobId,
    jobAccessToken: presign.jobAccessToken,
    remainingUploads: presign.remainingUploads,
    durationSec,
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
      presign.contentType,
      (percent) => onProgress({ phase: 'uploading', percent }),
    )

    await saveHistory({
      ...baseRecord,
      updatedAt: new Date().toISOString(),
      status: 'processing',
    })

    onProgress({ phase: 'done', percent: 100 })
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
