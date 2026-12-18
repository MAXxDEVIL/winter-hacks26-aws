// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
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
    let seenGuestId: string | null = null
    server.use(
      http.post('*/api/uploads/presign', async ({ request }) => {
        seenGuestId = request.headers.get('x-guest-id')
        return HttpResponse.json({
          jobId: 'mock-job-test',
          uploadUrl: 'http://localhost/mock-upload/mock-job-test',
          objectKey: 'uploads/mock-job-test-dinner.mp4',
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
          remainingUploads: 2,
        })
      }),
      http.put(
        '*/mock-upload/:jobId',
        async () => new HttpResponse(null, { status: 200 }),
      ),
      http.post(
        '*/api/jobs',
        async () => new HttpResponse(null, { status: 202 }),
      ),
      http.get('*/api/jobs/:jobId', () =>
        HttpResponse.json({
          jobId: 'mock-job-test',
          status: 'completed',
          stage: 'recipe_generation',
          progressPercent: 100,
          message: 'Mock recipe ready.',
          updatedAt: new Date().toISOString(),
          remainingUploads: 2,
        }),
      ),
      http.get('*/api/jobs/:jobId/recipe', () =>
        HttpResponse.json({
          jobId: 'mock-job-test',
          title: 'Sample recipe (mock)',
          summary: 'Mock data for local development. No video was analyzed.',
          ingredients: [
            {
              name: 'Ghee',
              quantity: '1',
              unit: 'teaspoon',
              measurementStatus: 'estimated',
              originalText: 'thoda sa ghee',
            },
          ],
          steps: [
            {
              stepNumber: 1,
              instruction: 'Add the ghee to a warm pan.',
              timestampSeconds: 12,
              visualCue: 'A small spoon adds fat to the pan.',
            },
          ],
          playbackUrl: null,
          warnings: [
            'Mock mode is enabled. This recipe was not generated from video.',
          ],
        }),
      ),
    )
    const presign = await presignUpload({
      filename: 'dinner.mp4',
      contentType: 'video/mp4',
      sizeBytes: 1234,
    })

    expect(presign.jobId).toContain('mock-job-')
    expect(presign.remainingUploads).toBe(2)
    expect(seenGuestId).toBeTruthy()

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

    const status = await getJobStatus(presign.jobId)
    expect(status.status).toBe('completed')
    expect(status.remainingUploads).toBe(2)

    const recipe = await getRecipe(presign.jobId)
    expect(recipe.jobId).toBe(presign.jobId)
    expect(recipe.ingredients.length).toBeGreaterThan(0)
  })

  it('maps 429 to ApiError with remaining quota', async () => {
    server.use(
      http.post('*/api/uploads/presign', () =>
        HttpResponse.json(
          { message: 'Daily upload limit reached.', remainingUploads: 0 },
          { status: 429, headers: { 'x-daily-uploads-remaining': '0' } },
        ),
      ),
    )

    await expect(
      presignUpload({
        filename: 'dinner.mp4',
        contentType: 'video/mp4',
        sizeBytes: 1,
      }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 429,
      remainingUploads: 0,
    })
  })
})
