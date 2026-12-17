import { createJob, presignUpload, uploadToSignedUrl } from '../../lib/api'
import { env } from '../../lib/env'

export type UploadProgress = {
  phase: 'presign' | 'uploading' | 'creating-job' | 'done'
  percent: number | null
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
): Promise<string> {
  onProgress({ phase: 'presign', percent: null })
  const presign = await presignUpload({
    filename: file.name,
    contentType: file.type || 'video/mp4',
    sizeBytes: file.size,
  })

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

  onProgress({ phase: 'done', percent: 100 })
  return presign.jobId
}
