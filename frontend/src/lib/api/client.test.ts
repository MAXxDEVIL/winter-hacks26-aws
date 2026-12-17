// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { env } from '../env'
import { server } from '../../mocks/server'
import {
  createJob,
  getJobStatus,
  getRecipe,
  presignUpload,
  uploadToSignedUrl,
} from './client'

beforeAll(() => {
  // Node test uses absolute URL so axios can parse it; MSW intercepts.
  env.VITE_USE_MOCK_API = true
  env.VITE_API_BASE_URL = 'http://localhost'
  server.listen()
})
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

describe('API client (MSW)', () => {
  it('runs presign -> upload -> create job -> poll -> recipe', async () => {
    const presign = await presignUpload({
      filename: 'dinner.mp4',
      contentType: 'video/mp4',
      sizeBytes: 1234,
    })

    expect(presign.jobId).toContain('mock-job-')
    expect(presign.uploadUrl).toContain('/mock-upload/')

    await uploadToSignedUrl(
      presign.uploadUrl,
      new Blob(['video']),
      'video/mp4',
      presign.requiredHeaders,
    )

    await createJob({
      jobId: presign.jobId,
      objectKey: presign.objectKey,
      originalFilename: 'dinner.mp4',
      contentType: 'video/mp4',
    })

    const first = await getJobStatus(presign.jobId)
    expect(['processing', 'completed']).toContain(first.status)

    await getJobStatus(presign.jobId)
    const last = await getJobStatus(presign.jobId)
    expect(last.status).toBe('completed')

    const recipe = await getRecipe(presign.jobId)
    expect(recipe.jobId).toBe(presign.jobId)
    expect(recipe.ingredients.length).toBeGreaterThan(0)
    expect(recipe.steps.length).toBeGreaterThan(0)
  })
})
