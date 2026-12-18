import { createJob, presignUpload, uploadToSignedUrl } from '../../lib/api'
import { env } from '../../lib/env'
import { getGuestId } from '../../lib/storage/guestId'
import { saveHistory } from '../../lib/storage/history'

export type UploadProgress = {
  phase: 'presign' | 'uploading' | 'creating-job' | 'done'
  percent: number | null
}

export type UploadResult = {
  jobId: string
  remainingUploads?: number
}

export function validateVideoFile(file: File): string | null {
  if (!file.type.startsWith('video/')) {
    return 'Choose a video file.'
  }
  if (file.size === 0) {
    return 'File is empty. Choose a video with content.'
  }
  const maxBytes = env.VITE_MAX_UPLOAD_MB * 1024 * 1024
  if (file.size > maxBytes) {
    return `File is too large. Maximum size is ${env.VITE_MAX_UPLOAD_MB} MB.`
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
