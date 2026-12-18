import axios from 'axios'
import { assertApiBaseUrl, env } from '../env'
import { getGuestId } from '../storage/guestId'
import {
  createJobRequestSchema,
  jobStatusResponseSchema,
  presignUploadRequestSchema,
  presignUploadResponseSchema,
  recipeResponseSchema,
} from './schemas'
import type {
  CreateJobRequest,
  JobStatusResponse,
  PresignUploadRequest,
  PresignUploadResponse,
  RecipeResponse,
} from './types'

const api = axios.create({
  baseURL: env.VITE_API_BASE_URL || undefined,
  headers: { Accept: 'application/json' },
})

function requireApi() {
  if (env.VITE_USE_MOCK_API) {
    api.defaults.baseURL = env.VITE_API_BASE_URL || 'http://localhost'
    return
  }
  api.defaults.baseURL = assertApiBaseUrl()
}

function guestHeaders() {
  return { 'X-Guest-Id': getGuestId() }
}

function readRemaining(
  headers: Record<string, unknown> | undefined,
  body: { remainingUploads?: number; dailyRemaining?: number } | undefined,
): number | undefined {
  const fromBody = body?.remainingUploads ?? body?.dailyRemaining
  if (typeof fromBody === 'number') return fromBody
  const raw =
    headers?.['x-daily-uploads-remaining'] ?? headers?.['x-remaining-uploads']
  const n =
    typeof raw === 'string' ? Number(raw) : typeof raw === 'number' ? raw : NaN
  return Number.isFinite(n) ? n : undefined
}

export class ApiError extends Error {
  status?: number
  remainingUploads?: number
  constructor(
    message: string,
    opts?: { status?: number; remainingUploads?: number; cause?: unknown },
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = opts?.status
    this.remainingUploads = opts?.remainingUploads
    if (opts?.cause) this.cause = opts.cause
  }
}

function toApiError(error: unknown): unknown {
  if (!axios.isAxiosError(error)) return error
  const status = error.response?.status
  const data = error.response?.data as
    | { message?: string; remainingUploads?: number; dailyRemaining?: number }
    | undefined
  const remaining = readRemaining(
    error.response?.headers as Record<string, unknown> | undefined,
    data,
  )
  if (status === 429) {
    return new ApiError(
      data?.message || 'Daily upload limit reached. Try again later.',
      { status, remainingUploads: remaining, cause: error },
    )
  }
  if (status) {
    return new ApiError(data?.message || error.message, {
      status,
      remainingUploads: remaining,
      cause: error,
    })
  }
  return error
}

export async function presignUpload(
  request: PresignUploadRequest,
): Promise<PresignUploadResponse & { remainingUploads?: number }> {
  requireApi()
  const body = presignUploadRequestSchema.parse(request)
  try {
    const { data, headers } = await api.post('/api/uploads/presign', body, {
      headers: guestHeaders(),
    })
    const parsed = presignUploadResponseSchema.parse(data)
    const remainingUploads = readRemaining(
      headers as Record<string, unknown>,
      parsed,
    )
    return { ...parsed, remainingUploads }
  } catch (error) {
    throw toApiError(error)
  }
}

export async function uploadToSignedUrl(
  uploadUrl: string,
  file: Blob,
  contentType: string,
  requiredHeaders?: Record<string, string>,
  onProgress?: (percent: number) => void,
): Promise<void> {
  try {
    await axios.put(uploadUrl, file, {
      headers: { 'Content-Type': contentType, ...requiredHeaders },
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return
        onProgress(Math.round((event.loaded / event.total) * 100))
      },
    })
  } catch (error) {
    throw toApiError(error)
  }
}

export async function createJob(request: CreateJobRequest): Promise<void> {
  requireApi()
  const body = createJobRequestSchema.parse(request)
  try {
    await api.post('/api/jobs', body, { headers: guestHeaders() })
  } catch (error) {
    throw toApiError(error)
  }
}

export async function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  requireApi()
  try {
    const { data, headers } = await api.get(
      `/api/jobs/${encodeURIComponent(jobId)}`,
      {
        headers: guestHeaders(),
      },
    )
    const parsed = jobStatusResponseSchema.parse(data)
    const remainingUploads = readRemaining(
      headers as Record<string, unknown>,
      parsed,
    )
    return { ...parsed, remainingUploads }
  } catch (error) {
    throw toApiError(error)
  }
}

export async function getRecipe(jobId: string): Promise<RecipeResponse> {
  requireApi()
  try {
    const { data } = await api.get(
      `/api/jobs/${encodeURIComponent(jobId)}/recipe`,
      {
        headers: guestHeaders(),
      },
    )
    return recipeResponseSchema.parse(data)
  } catch (error) {
    throw toApiError(error)
  }
}

export function isMockApiEnabled() {
  return env.VITE_USE_MOCK_API
}
