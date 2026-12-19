import { expect, it } from 'vitest'
import {
  jobStatusResponseSchema,
  presignUploadRequestSchema,
  recipeResponseSchema,
} from './schemas'

const job_id = crypto.randomUUID()
it('requires matching file formats and separate browser and request IDs', () => {
  const request = {
    filename: 'dinner.mp4',
    content_type: 'video/mp4',
    size_bytes: 1024,
    duration_seconds: 12.5,
    source: 'upload',
    browser_id: crypto.randomUUID(),
    idempotency_key: crypto.randomUUID(),
  }
  expect(presignUploadRequestSchema.parse(request)).toEqual(request)
  expect(() =>
    presignUploadRequestSchema.parse({
      ...request,
      idempotency_key: request.browser_id,
    }),
  ).toThrow()
  expect(() =>
    presignUploadRequestSchema.parse({ ...request, filename: 'dinner.mov' }),
  ).toThrow()
})
it('accepts expired jobs and rejects unknown states', () => {
  const status = { job_id, status: 'expired', stage: 'upload' }
  expect(jobStatusResponseSchema.parse(status).status).toBe('expired')
  expect(() =>
    jobStatusResponseSchema.parse({ ...status, status: 'done' }),
  ).toThrow()
})
it('maps recipe fields including fractional timestamps and uncertain amounts', () => {
  const recipe = recipeResponseSchema.parse({
    job_id,
    title: 'Soup',
    ingredients: [
      { name: 'Salt', quantity: null, measurement_status: 'unknown' },
    ],
    steps: [
      {
        step: 1,
        instruction: 'Mix',
        visual_cue: 'Steam',
        start_seconds: 1.5,
        end_seconds: 4,
        needs_confirmation: true,
      },
    ],
  })
  expect(recipe.ingredients[0]?.measurementStatus).toBe('unknown')
  expect(recipe.steps[0]).toMatchObject({
    timestampSeconds: 1.5,
    endSeconds: 4,
    needsConfirmation: true,
    visualCue: 'Steam',
  })
})
