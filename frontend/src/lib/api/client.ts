import axios from 'axios'
import { assertApiBaseUrl, env } from '../env'
import {
  jobStatusResponseSchema,
  jobTokenSchema,
  presignUploadRequestSchema,
  presignUploadResponseSchema,
  recipeResponseSchema,
} from './schemas'
import type { PresignUploadRequest } from './types'

export function isMockApiEnabled() {
  return env.VITE_USE_MOCK_API
}

function baseURL() {
  return isMockApiEnabled() ? 'https://mock.invalid' : assertApiBaseUrl()
}

export class ApiError extends Error {
  readonly status?: number
  readonly remainingUploads?: number
  constructor(message: string, status?: number, remainingUploads?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.remainingUploads = remainingUploads
  }
}

function apiError(error: unknown) {
  if (!axios.isAxiosError(error)) return error
  const status = error.response?.status
  const data = error.response?.data
  if (status === 429) {
    if (data?.restriction === 'active_job')
      return new ApiError(
        'Another video is still processing. Wait for it to finish.',
        status,
      )
    return new ApiError(
      'Daily upload limit reached. Try again tomorrow.',
      status,
      0,
    )
  }
  if (status === 401)
    return new ApiError('Job access token missing or invalid.', status)
  if (status === 404) return new ApiError('Job unavailable or expired.', status)
  if (status === 400 || status === 409)
    return new ApiError(
      typeof data?.error === 'string' ? data.error : 'Request rejected.',
      status,
    )
  return new ApiError(
    status
      ? 'Service unavailable. Try again later.'
      : 'Connection failed. Check your network and retry.',
    status,
  )
}

export async function presignUpload(request: PresignUploadRequest) {
  const body = presignUploadRequestSchema.parse(request)
  try {
    const { data } = await axios.post('/upload', body, { baseURL: baseURL() })
    const result = presignUploadResponseSchema.parse(data)
    if (result.contentType !== body.content_type)
      throw new ApiError('Upload format mismatch.')
    return result
  } catch (error) {
    throw apiError(error)
  }
}

export async function uploadToSignedUrl(
  uploadUrl: string,
  file: Blob,
  contentType: string,
  onProgress: (percent: number) => void,
) {
  try {
    await axios.put(uploadUrl, file, {
      headers: { 'Content-Type': contentType, 'If-None-Match': '*' },
      onUploadProgress: (event) => {
        if (event.total)
          onProgress(Math.round((event.loaded / event.total) * 100))
      },
    })
  } catch (error) {
    const status = axios.isAxiosError(error)
      ? error.response?.status
      : undefined
    throw new ApiError(
      status === 412
        ? 'This video was already uploaded. Check your job history.'
        : 'Video upload failed. Check your connection and retry.',
      status,
    )
  }
}

async function getJob(
  path: 'status' | 'recipe',
  jobId: string,
  token?: string,
): Promise<unknown> {
  if (!jobTokenSchema.safeParse(token).success)
    throw new ApiError(
      'This browser has no valid access token for this job.',
      401,
    )
  try {
    const { data } = await axios.get(`/${path}/${encodeURIComponent(jobId)}`, {
      baseURL: baseURL(),
      headers: { Authorization: `Bearer ${token}` },
    })
    if (data?.job_id !== jobId)
      throw new ApiError('Unexpected job ID in server response.')
    return data
  } catch (error) {
    throw apiError(error)
  }
}

export async function getJobStatus(jobId: string, token?: string) {
  return jobStatusResponseSchema.parse(await getJob('status', jobId, token))
}

export async function getRecipe(jobId: string, token?: string) {
  return recipeResponseSchema.parse(await getJob('recipe', jobId, token))
}
