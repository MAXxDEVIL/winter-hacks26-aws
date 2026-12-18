import { z } from 'zod'

export const jobStatusSchema = z.enum([
  'pending',
  'processing',
  'completed',
  'failed',
])
export const jobStageSchema = z.enum([
  'upload',
  'transcription',
  'video_analysis',
  'recipe_generation',
])
export const measurementStatusSchema = z.enum([
  'stated',
  'estimated',
  'unknown',
])

export const presignUploadRequestSchema = z.object({
  filename: z.string().min(1),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
})

export const presignUploadResponseSchema = z.object({
  jobId: z.string().min(1),
  uploadUrl: z.string().url(),
  objectKey: z.string().min(1),
  requiredHeaders: z.record(z.string(), z.string()).optional(),
  expiresAt: z.string().min(1),
  remainingUploads: z.number().int().nonnegative().optional(),
  dailyRemaining: z.number().int().nonnegative().optional(),
})

export const createJobRequestSchema = z.object({
  jobId: z.string().min(1),
  objectKey: z.string().min(1),
  originalFilename: z.string().min(1),
  contentType: z.string().min(1),
})

export const jobStatusResponseSchema = z.object({
  jobId: z.string().min(1),
  status: jobStatusSchema,
  stage: jobStageSchema.nullable(),
  progressPercent: z.number().min(0).max(100).nullable(),
  message: z.string().nullable(),
  updatedAt: z.string().min(1),
  remainingUploads: z.number().int().nonnegative().optional(),
  dailyRemaining: z.number().int().nonnegative().optional(),
})

export const recipeIngredientSchema = z.object({
  name: z.string().min(1),
  quantity: z.union([z.string(), z.number()]).nullable(),
  unit: z.string().nullable(),
  measurementStatus: measurementStatusSchema,
  originalText: z.string().nullable(),
})

export const recipeStepSchema = z.object({
  stepNumber: z.number().int().positive(),
  instruction: z.string().min(1),
  timestampSeconds: z.number().nonnegative().nullable(),
  visualCue: z.string().nullable(),
})

export const recipeResponseSchema = z.object({
  jobId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().nullable(),
  ingredients: z.array(recipeIngredientSchema),
  steps: z.array(recipeStepSchema),
  playbackUrl: z.string().url().nullable(),
  warnings: z.array(z.string()),
})

export type PresignUploadResponse = z.infer<typeof presignUploadResponseSchema>
export type JobStatusResponse = z.infer<typeof jobStatusResponseSchema>
export type RecipeResponse = z.infer<typeof recipeResponseSchema>
