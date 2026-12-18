import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { AlertCircleIcon, CheckCircle2Icon, Loader2Icon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ApiError, getJobStatus, getRecipe } from '../lib/api'
import type { JobStage, JobStatus } from '../lib/api'
import { patchHistory, getHistory } from '../lib/storage/history'
import type { HistoryRecord } from '../lib/storage/history'

type UiStage =
  | 'upload'
  | 'transcription'
  | 'video_analysis'
  | 'recipe_generation'
  | 'completed'
  | 'failed'

const STAGES: { key: UiStage; label: string }[] = [
  { key: 'upload', label: 'Uploading' },
  { key: 'transcription', label: 'Transcription' },
  { key: 'video_analysis', label: 'Video analysis' },
  { key: 'recipe_generation', label: 'Recipe generation' },
  { key: 'completed', label: 'Completed / Failed' },
]

function stageFor(status: JobStatus, stage: JobStage | null): UiStage {
  if (status === 'failed') return 'failed'
  if (status === 'completed') return 'completed'
  if (stage === 'transcription') return 'transcription'
  if (stage === 'video_analysis') return 'video_analysis'
  if (stage === 'recipe_generation') return 'recipe_generation'
  return 'upload'
}

function stageIndex(ui: UiStage): number {
  if (ui === 'failed') return 4
  return STAGES.findIndex((s) => s.key === ui)
}

function labelFor(ui: UiStage): string {
  if (ui === 'failed') return 'Failed'
  if (ui === 'completed') return 'Completed'
  return STAGES.find((s) => s.key === ui)?.label ?? 'Processing'
}

export default function JobPage() {
  const { jobId = '' } = useParams()

  const historyQuery = useQuery({
    queryKey: ['history', jobId],
    queryFn: () => getHistory(jobId),
    enabled: !!jobId,
  })

  const jobQuery = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => getJobStatus(jobId),
    enabled: !!jobId,
    refetchInterval: (query) => {
      const data = query.state.data
      if (!data) return 2000
      if (data.status === 'completed' || data.status === 'failed') return false
      return 2000
    },
    retry: (count, error) => {
      if (error instanceof ApiError && error.status === 429) return false
      return count < 2
    },
  })

  const job = jobQuery.data
  const uiStage = job ? stageFor(job.status, job.stage) : 'upload'
  const done = job?.status === 'completed'
  const failed = job?.status === 'failed'

  const recipeQuery = useQuery({
    queryKey: ['recipe', jobId],
    queryFn: () => getRecipe(jobId),
    enabled: !!jobId && done,
    retry: 1,
  })

  useEffect(() => {
    if (!jobId || !job) return
    void patchHistory(jobId, {
      status: job.status === 'pending' ? 'processing' : job.status,
      error:
        job.status === 'failed'
          ? (job.message ?? 'Processing failed.')
          : undefined,
      updatedAt: job.updatedAt,
    })
  }, [jobId, job])

  useEffect(() => {
    const recipe = recipeQuery.data
    if (!jobId || !recipe) return
    void patchHistory(jobId, {
      title: recipe.title,
      status: 'completed',
      updatedAt: new Date().toISOString(),
    })
  }, [jobId, recipeQuery.data])

  const errorMessage = useMemo(() => {
    const err = jobQuery.error ?? recipeQuery.error
    if (!err) return null
    if (err instanceof ApiError) return err.message
    return err instanceof Error ? err.message : 'Something went wrong.'
  }, [jobQuery.error, recipeQuery.error])

  const remaining = job?.remainingUploads
  const history: HistoryRecord | null = historyQuery.data ?? null

  function downloadRecipe() {
    const recipe = recipeQuery.data
    if (!recipe) return
    const payload = { ...recipe } // no token field exists; keep safe
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(recipe.title || 'recipe').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="max-w-[900px] space-y-6">
      <div>
        <p className="eyebrow">KITCHEN ORDER TICKET</p>
        <h1>{recipeQuery.data?.title ?? history?.title ?? 'Recipe job'}</h1>
        <p className="intro-copy break-all">
          Job <strong>{jobId}</strong>
        </p>
        {typeof remaining === 'number' && (
          <p className="text-sm font-base">
            Daily uploads remaining: {remaining}
          </p>
        )}
      </div>

      {errorMessage && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Problem loading job</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Status</CardTitle>
          <CardDescription>
            {job?.message ??
              (jobQuery.isLoading
                ? 'Loading job status...'
                : 'Waiting for status.')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            {STAGES.map((s, i) => {
              const current = stageIndex(uiStage)
              const isDone = failed
                ? i < 4
                : i < current || (uiStage === 'completed' && i <= 4)
              const isCurrent = i === current
              return (
                <div
                  key={s.key}
                  className="flex items-center gap-3 text-sm font-base"
                >
                  <span
                    className={`inline-flex size-6 items-center justify-center border-2 border-border ${isDone || isCurrent ? 'bg-main text-main-foreground' : 'bg-secondary-background'}`}
                  >
                    {isDone && !isCurrent ? (
                      <CheckCircle2Icon className="size-4" />
                    ) : isCurrent && !done && !failed ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                      <span>{i + 1}</span>
                    )}
                  </span>
                  <span className={isCurrent ? 'font-heading' : ''}>
                    {s.key === 'completed' && failed ? 'Failed' : s.label}
                  </span>
                  {isCurrent && (
                    <span className="text-foreground/70">
                      ({labelFor(uiStage)})
                    </span>
                  )}
                </div>
              )
            })}
          </div>

          {typeof job?.progressPercent === 'number' && (
            <div className="space-y-2">
              <p className="text-sm font-base">
                Progress: {job.progressPercent}%
              </p>
              <Progress value={job.progressPercent} />
            </div>
          )}

          {jobQuery.isFetching && !done && !failed && (
            <p className="text-sm text-foreground/70" aria-live="polite">
              Checking status...
            </p>
          )}
        </CardContent>
      </Card>

      {failed && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Recipe generation failed</AlertTitle>
          <AlertDescription>
            {job?.message ?? 'The job failed.'} You can upload another video.
          </AlertDescription>
        </Alert>
      )}

      {recipeQuery.isLoading && done && (
        <Card>
          <CardContent className="py-6">
            <p className="font-base">Loading recipe...</p>
          </CardContent>
        </Card>
      )}

      {recipeQuery.data && (
        <Card>
          <CardHeader>
            <CardTitle>{recipeQuery.data.title}</CardTitle>
            {recipeQuery.data.summary && (
              <CardDescription>{recipeQuery.data.summary}</CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-6">
            {recipeQuery.data.warnings.length > 0 && (
              <Alert>
                <AlertCircleIcon />
                <AlertTitle>Notes</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-5">
                    {recipeQuery.data.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <div>
              <h2 className="text-xl mb-3">Ingredients</h2>
              <ul className="space-y-2">
                {recipeQuery.data.ingredients.map((ing, i) => (
                  <li
                    key={i}
                    className="border-2 border-border bg-secondary-background p-3 shadow-shadow"
                  >
                    <div className="font-heading">{ing.name}</div>
                    <div className="text-sm">
                      {[ing.quantity, ing.unit]
                        .filter((v) => v !== null && v !== '')
                        .join(' ') || 'Amount unknown'}
                      {' · '}
                      <span className="uppercase">{ing.measurementStatus}</span>
                    </div>
                    {ing.originalText && (
                      <div className="text-sm text-foreground/70">
                        “{ing.originalText}”
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="text-xl mb-3">Steps</h2>
              <ol className="space-y-3">
                {recipeQuery.data.steps.map((step) => (
                  <li
                    key={step.stepNumber}
                    className="border-2 border-border bg-secondary-background p-3 shadow-shadow"
                  >
                    <div className="font-heading">Step {step.stepNumber}</div>
                    <p className="mt-1">{step.instruction}</p>
                    <div className="mt-2 text-sm text-foreground/70">
                      {typeof step.timestampSeconds === 'number'
                        ? `Timestamp: ${formatTime(step.timestampSeconds)}`
                        : 'Timestamp: not available'}
                      {step.visualCue ? ` · Cue: ${step.visualCue}` : ''}
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button onClick={downloadRecipe}>Download recipe JSON</Button>
              <Button
                variant="neutral"
                onClick={() => {
                  window.location.href = '/upload'
                }}
              >
                Upload another
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!recipeQuery.data && (
        <div>
          <Button
            variant="neutral"
            onClick={() => {
              window.location.href = '/upload'
            }}
          >
            Back to upload
          </Button>
        </div>
      )}
    </section>
  )
}

function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}
