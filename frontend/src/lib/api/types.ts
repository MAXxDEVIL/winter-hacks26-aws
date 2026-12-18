export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed'
export type JobStage =
  'upload' | 'transcription' | 'video_analysis' | 'recipe_generation'

export type MeasurementStatus = 'stated' | 'estimated' | 'unknown'

export type PresignUploadRequest = {
  filename: string
  contentType: string
  sizeBytes: number
}

export type PresignUploadResponse = {
  jobId: string
  uploadUrl: string
  objectKey: string
  requiredHeaders?: Record<string, string>
  expiresAt: string
  remainingUploads?: number
  dailyRemaining?: number
}

export type CreateJobRequest = {
  jobId: string
  objectKey: string
  originalFilename: string
  contentType: string
}

export type JobStatusResponse = {
  jobId: string
  status: JobStatus
  stage: JobStage | null
  progressPercent: number | null
  message: string | null
  updatedAt: string
  remainingUploads?: number
  dailyRemaining?: number
}

export type RecipeIngredient = {
  name: string
  quantity: string | number | null
  unit: string | null
  measurementStatus: MeasurementStatus
  originalText: string | null
}

export type RecipeStep = {
  stepNumber: number
  instruction: string
  timestampSeconds: number | null
  visualCue: string | null
}

export type RecipeResponse = {
  jobId: string
  title: string
  summary: string | null
  ingredients: RecipeIngredient[]
  steps: RecipeStep[]
  playbackUrl: string | null
  warnings: string[]
}
