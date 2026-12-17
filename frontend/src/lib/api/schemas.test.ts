import { describe, expect, it } from 'vitest'
import {
  createJobRequestSchema,
  jobStatusResponseSchema,
  presignUploadRequestSchema,
  presignUploadResponseSchema,
  recipeResponseSchema,
} from './schemas'

describe('API schemas', () => {
  it('accepts the prompt presign contract', () => {
    const request = presignUploadRequestSchema.parse({
      filename: 'dinner.mp4',
      contentType: 'video/mp4',
      sizeBytes: 1024,
    })
    expect(request.filename).toBe('dinner.mp4')

    const response = presignUploadResponseSchema.parse({
      jobId: 'job-1',
      uploadUrl: 'https://example.com/upload',
      objectKey: 'uploads/job-1.mp4',
      expiresAt: '2026-06-10T12:00:00Z',
    })
    expect(response.jobId).toBe('job-1')
  })

  it('accepts job status and recipe contract', () => {
    const job = createJobRequestSchema.parse({
      jobId: 'job-1',
      objectKey: 'uploads/job-1.mp4',
      originalFilename: 'dinner.mp4',
      contentType: 'video/mp4',
    })
    expect(job.jobId).toBe('job-1')

    const status = jobStatusResponseSchema.parse({
      jobId: 'job-1',
      status: 'processing',
      stage: 'transcription',
      progressPercent: 20,
      message: null,
      updatedAt: '2026-06-10T12:00:00Z',
    })
    expect(status.stage).toBe('transcription')

    const recipe = recipeResponseSchema.parse({
      jobId: 'job-1',
      title: 'Test recipe',
      summary: null,
      ingredients: [
        {
          name: 'Salt',
          quantity: null,
          unit: null,
          measurementStatus: 'unknown',
          originalText: null,
        },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: 'Cook it.',
          timestampSeconds: 3,
          visualCue: null,
        },
      ],
      playbackUrl: null,
      warnings: [],
    })
    expect(recipe.ingredients[0]?.measurementStatus).toBe('unknown')
  })

  it('rejects invalid status values', () => {
    expect(() =>
      jobStatusResponseSchema.parse({
        jobId: 'job-1',
        status: 'done',
        stage: null,
        progressPercent: null,
        message: null,
        updatedAt: '2026-06-10T12:00:00Z',
      }),
    ).toThrow()
  })
})
