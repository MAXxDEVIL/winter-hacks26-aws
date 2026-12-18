// @vitest-environment node
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '../../mocks/server'
import { env } from '../env'
import {
  getJobStatus,
  getRecipe,
  presignUpload,
  uploadToSignedUrl,
} from './client'

const mock = env.VITE_USE_MOCK_API
beforeAll(() => {
  env.VITE_USE_MOCK_API = true
  server.listen()
})
afterEach(() => server.resetHandlers())
afterAll(() => {
  server.close()
  env.VITE_USE_MOCK_API = mock
})
const request = {
  filename: 'video.mp4',
  content_type: 'video/mp4',
  size_bytes: 4,
  duration_seconds: 12,
  browser_id: crypto.randomUUID(),
  source: 'upload',
  idempotency_key: crypto.randomUUID(),
} as const

it('reserves once, uploads without credentials, and retrieves status and recipe with the job token', async () => {
  const upload = await presignUpload(request)
  const { jobId, jobAccessToken } = upload
  expect(upload.remainingUploads).toBe(2)
  expect((await presignUpload(request)).jobId).toBe(jobId)
  await expect(getJobStatus(jobId)).rejects.toMatchObject({ status: 401 })
  await expect(getRecipe(jobId, jobAccessToken)).rejects.toMatchObject({
    status: 409,
  })
  await uploadToSignedUrl(
    upload.uploadUrl,
    new Blob(['test']),
    upload.contentType,
    () => {},
  )
  for (const stage of [
    'transcription',
    'video_analysis',
    'recipe_generation',
  ]) {
    expect((await getJobStatus(jobId, jobAccessToken)).stage).toBe(stage)
  }
  expect((await getJobStatus(jobId, jobAccessToken)).status).toBe('completed')
  expect(
    (await getRecipe(jobId, jobAccessToken)).steps[0]?.timestampSeconds,
  ).toBe(12)
})
it.each(['active_job', 'daily'])(
  'distinguishes %s restrictions',
  async (restriction) => {
    server.use(
      http.post('https://mock.invalid/upload', () =>
        HttpResponse.json({ restriction }, { status: 429 }),
      ),
    )
    await expect(presignUpload(request)).rejects.toMatchObject({
      status: 429,
      remainingUploads: restriction === 'active_job' ? undefined : 0,
    })
  },
)
it('rejects legacy job IDs used as access tokens before sending a request', async () => {
  await expect(
    getRecipe(request.browser_id, request.browser_id),
  ).rejects.toMatchObject({ status: 401 })
})
it('does not expose signed upload URLs on failure', async () => {
  server.use(
    http.put(
      'https://mock.invalid/failed',
      () => new HttpResponse(null, { status: 403 }),
    ),
  )
  await expect(
    uploadToSignedUrl(
      'https://mock.invalid/failed?signature=private',
      new Blob(['test']),
      'video/mp4',
      () => {},
    ),
  ).rejects.toMatchObject({
    status: 403,
    message: expect.not.stringContaining('private'),
  })
})
