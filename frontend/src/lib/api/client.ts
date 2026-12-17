import axios from 'axios'
import { assertApiBaseUrl, env } from '../env'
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

export async function presignUpload(
  request: PresignUploadRequest,
): Promise<PresignUploadResponse> {
  requireApi()
  const body = presignUploadRequestSchema.parse(request)
  const { data } = await api.post('/api/uploads/presign', body)
  return presignUploadResponseSchema.parse(data)
}

export async function uploadToSignedUrl(
  uploadUrl: string,
  file: Blob,
  contentType: string,
  requiredHeaders?: Record<string, string>,
  onProgress?: (percent: number) => void,
): Promise<void> {
  await axios.put(uploadUrl, file, {
    headers: { 'Content-Type': contentType, ...requiredHeaders },
    onUploadProgress: (event) => {
      if (!onProgress || !event.total) return
      onProgress(Math.round((event.loaded / event.total) * 100))
    },
  })
}

export async function createJob(request: CreateJobRequest): Promise<void> {
  requireApi()
  const body = createJobRequestSchema.parse(request)
  await api.post('/api/jobs', body)
}

export async function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  requireApi()
  const { data } = await api.get(`/api/jobs/${encodeURIComponent(jobId)}`)
  return jobStatusResponseSchema.parse(data)
}

export async function getRecipe(jobId: string): Promise<RecipeResponse> {
  requireApi()
  const { data } = await api.get(
    `/api/jobs/${encodeURIComponent(jobId)}/recipe`,
  )
  return recipeResponseSchema.parse(data)
}

export function isMockApiEnabled() {
  return env.VITE_USE_MOCK_API
}
