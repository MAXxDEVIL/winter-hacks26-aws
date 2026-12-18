import { http, HttpResponse } from 'msw'
import { presignUploadRequestSchema } from '../lib/api/schemas'

const jobs = new Map<string, { token: string; stage: number }>()
const stages = [
  'upload',
  'transcription',
  'video_analysis',
  'recipe_generation',
]
const missing = () =>
  HttpResponse.json({ error: 'Job not found' }, { status: 404 })
const base = 'https://mock.invalid'

export const handlers = [
  http.post(`${base}/upload`, async ({ request }) => {
    const body = presignUploadRequestSchema.parse(await request.json())
    const id = body.idempotency_key
    const job = jobs.get(id) ?? {
      token: (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', ''),
      stage: 0,
    }
    jobs.set(id, job)
    return HttpResponse.json({
      job_id: id,
      job_token: job.token,
      upload_url: `${base}/mock-upload/${id}`,
      content_type: body.content_type,
      expires_in: 900,
      remaining_daily_uploads: 2,
    })
  }),
  http.put(`${base}/mock-upload/:id`, ({ request, params }) => {
    const job = jobs.get(String(params.id))
    if (!job) return missing()
    if (
      request.headers.get('If-None-Match') !== '*' ||
      request.headers.has('Authorization')
    )
      return new HttpResponse(null, { status: 403 })
    job.stage = 1
    return new HttpResponse(null, { status: 200 })
  }),
  http.get(`${base}/status/:id`, ({ request, params }) => {
    const job = jobs.get(String(params.id))
    if (!job || request.headers.get('Authorization') !== `Bearer ${job.token}`)
      return missing()
    const stage = stages[job.stage]
    if (stage && job.stage > 0) job.stage++
    return HttpResponse.json({
      job_id: params.id,
      status: !stage
        ? 'completed'
        : stage === 'upload'
          ? 'pending'
          : 'processing',
      stage: stage ?? 'recipe_generation',
    })
  }),
  http.get(`${base}/recipe/:id`, ({ request, params }) => {
    const job = jobs.get(String(params.id))
    if (!job || request.headers.get('Authorization') !== `Bearer ${job.token}`)
      return missing()
    if (job.stage < stages.length)
      return HttpResponse.json({ error: 'Recipe not ready' }, { status: 409 })
    return HttpResponse.json({
      job_id: params.id,
      title: 'Sample recipe (mock)',
      summary: 'Mock data for local development. No video was analyzed.',
      ingredients: [
        {
          name: 'Ghee',
          quantity: '1',
          unit: 'teaspoon',
          measurement_status: 'estimated',
          original_text: 'thoda sa ghee',
        },
      ],
      steps: [
        {
          step: 1,
          instruction: 'Add the ghee to a warm pan.',
          start_seconds: 12,
          visual_cue: 'A small spoon adds fat to the pan.',
        },
      ],
      playback_url: null,
      warnings: [
        'Mock mode is enabled. This recipe was not generated from video.',
      ],
    })
  }),
]
