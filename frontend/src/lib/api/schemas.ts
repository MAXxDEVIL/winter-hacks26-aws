import { z } from 'zod'

const id = z.string().uuid()
const format = z.enum(['video/mp4', 'video/webm'])
const signedUrl = z
  .string()
  .url()
  .regex(/^https:\/\//)
export const jobTokenSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const jobStatusSchema = z.enum([
  'pending',
  'processing',
  'completed',
  'failed',
  'expired',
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

export const presignUploadRequestSchema = z
  .object({
    filename: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[^/\\]+$/),
    content_type: format,
    size_bytes: z.number().int().positive(),
    duration_seconds: z.number().positive(),
    browser_id: id,
    source: z.enum(['upload', 'recording']),
    idempotency_key: id,
  })
  .refine(
    (r) =>
      r.browser_id !== r.idempotency_key &&
      r.filename.toLowerCase().endsWith('.' + r.content_type.slice(6)),
  )

export const presignUploadResponseSchema = z
  .object({
    job_id: id,
    job_token: jobTokenSchema,
    upload_url: signedUrl,
    content_type: format,
    expires_in: z.number().int().positive(),
    remaining_daily_uploads: z.number().int().nonnegative(),
  })
  .transform((r) => ({
    jobId: r.job_id,
    jobAccessToken: r.job_token,
    uploadUrl: r.upload_url,
    contentType: r.content_type,
    expiresIn: r.expires_in,
    remainingUploads: r.remaining_daily_uploads,
  }))

export const jobStatusResponseSchema = z
  .object({
    job_id: id,
    status: jobStatusSchema,
    stage: jobStageSchema,
    error: z.string().optional(),
  })
  .transform((r) => ({
    jobId: r.job_id,
    status: r.status,
    stage: r.stage,
    message: r.error ?? null,
  }))

export const recipeIngredientSchema = z
  .object({
    name: z.string().min(1),
    quantity: z.union([z.string(), z.number()]).nullable(),
    unit: z.string().nullish(),
    measurement_status: measurementStatusSchema,
    original_text: z.string().nullish(),
  })
  .transform((i) => ({
    name: i.name,
    quantity: i.quantity,
    unit: i.unit ?? null,
    measurementStatus: i.measurement_status,
    originalText: i.original_text ?? null,
  }))

export const recipeStepSchema = z
  .object({
    step: z.number().int().positive(),
    instruction: z.string().min(1),
    start_seconds: z.number().nonnegative().nullish(),
    end_seconds: z.number().nonnegative().nullish(),
    visual_cue: z.string().nullish(),
    needs_confirmation: z.boolean().optional(),
  })
  .transform((s) => ({
    stepNumber: s.step,
    instruction: s.instruction,
    timestampSeconds: s.start_seconds ?? null,
    endSeconds: s.end_seconds ?? null,
    visualCue: s.visual_cue ?? null,
    needsConfirmation: s.needs_confirmation ?? false,
  }))

export const recipeResponseSchema = z
  .object({
    job_id: id,
    title: z.string().min(1),
    ingredients: z.array(recipeIngredientSchema),
    steps: z.array(recipeStepSchema),
    playback_url: signedUrl.nullish(),
    summary: z.string().nullish(),
    warnings: z.array(z.string()).optional(),
  })
  .transform((r) => ({
    jobId: r.job_id,
    title: r.title,
    ingredients: r.ingredients,
    steps: r.steps,
    playbackUrl: r.playback_url ?? null,
    summary: r.summary ?? null,
    warnings: r.warnings ?? [],
  }))

export type PresignUploadResponse = z.infer<typeof presignUploadResponseSchema>
export type JobStatusResponse = z.infer<typeof jobStatusResponseSchema>
export type RecipeResponse = z.infer<typeof recipeResponseSchema>
