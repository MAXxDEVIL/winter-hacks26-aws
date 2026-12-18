import type { z } from 'zod'
import type {
  JobStatusResponse,
  RecipeResponse,
  presignUploadRequestSchema,
} from './schemas'

export type PresignUploadRequest = z.infer<typeof presignUploadRequestSchema>
export type JobStatus = JobStatusResponse['status']
export type JobStage = JobStatusResponse['stage']
export type RecipeIngredient = RecipeResponse['ingredients'][number]
export type MeasurementStatus = RecipeIngredient['measurementStatus']
export type RecipeStep = RecipeResponse['steps'][number]
