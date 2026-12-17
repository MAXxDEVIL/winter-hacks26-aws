import { delay, http, HttpResponse } from 'msw'
import type {
  CreateJobRequest,
  JobStatusResponse,
  PresignUploadRequest,
  RecipeResponse,
} from '../lib/api/types'

type JobRecord = {
  status: JobStatusResponse
  recipe: RecipeResponse
}

const jobs = new Map<string, JobRecord>()

function makeJobId() {
  return `mock-job-${Date.now()}`
}

function sampleRecipe(jobId: string): RecipeResponse {
  return {
    jobId,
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
  }
}

export const handlers = [
  http.post('*/api/uploads/presign', async ({ request }) => {
    const body = (await request.json()) as PresignUploadRequest
    const jobId = makeJobId()
    const record: JobRecord = {
      status: {
        jobId,
        status: 'pending',
        stage: 'upload',
        progressPercent: null,
        message: 'Waiting for upload.',
        updatedAt: new Date().toISOString(),
      },
      recipe: sampleRecipe(jobId),
    }
    jobs.set(jobId, record)
    return HttpResponse.json({
      jobId,
      uploadUrl: `http://localhost/mock-upload/${jobId}`,
      objectKey: `uploads/${jobId}-${body.filename}`,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    })
  }),

  http.put('*/mock-upload/:jobId', async () => {
    await delay(50)
    return new HttpResponse(null, { status: 200 })
  }),

  http.post('*/api/jobs', async ({ request }) => {
    const body = (await request.json()) as CreateJobRequest
    const existing = jobs.get(body.jobId)
    const record: JobRecord = existing ?? {
      status: {
        jobId: body.jobId,
        status: 'pending',
        stage: 'upload',
        progressPercent: null,
        message: null,
        updatedAt: new Date().toISOString(),
      },
      recipe: sampleRecipe(body.jobId),
    }
    record.status = {
      ...record.status,
      status: 'processing',
      stage: 'transcription',
      progressPercent: 10,
      message: 'Mock processing started.',
      updatedAt: new Date().toISOString(),
    }
    jobs.set(body.jobId, record)
    return new HttpResponse(null, { status: 202 })
  }),

  http.get('*/api/jobs/:jobId', ({ params }) => {
    const jobId = String(params.jobId)
    const record = jobs.get(jobId)
    if (!record) {
      return HttpResponse.json({ message: 'Job not found.' }, { status: 404 })
    }

    // Simple deterministic progression for local UI development.
    if (record.status.stage === 'transcription') {
      record.status = {
        ...record.status,
        stage: 'video_analysis',
        progressPercent: 55,
        updatedAt: new Date().toISOString(),
      }
    } else if (record.status.stage === 'video_analysis') {
      record.status = {
        ...record.status,
        stage: 'recipe_generation',
        progressPercent: 85,
        updatedAt: new Date().toISOString(),
      }
    } else if (record.status.stage === 'recipe_generation') {
      record.status = {
        ...record.status,
        status: 'completed',
        progressPercent: 100,
        message: 'Mock recipe ready.',
        updatedAt: new Date().toISOString(),
      }
    }

    return HttpResponse.json(record.status)
  }),

  http.get('*/api/jobs/:jobId/recipe', ({ params }) => {
    const jobId = String(params.jobId)
    const record = jobs.get(jobId)
    if (!record) {
      return HttpResponse.json(
        { message: 'Recipe not found.' },
        { status: 404 },
      )
    }
    return HttpResponse.json(record.recipe)
  }),
]
