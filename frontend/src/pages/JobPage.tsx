import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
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
import { Input } from '@/components/ui/input'
import { ApiError, getJobStatus, getRecipe } from '../lib/api'
import type { JobStage, JobStatus } from '../lib/api'
import { patchHistory, getHistory } from '../lib/storage/history'
import type { HistoryRecord } from '../lib/storage/history'

type IngredientEdit = { quantity: string; unit: string }
type IngredientEdits = Record<string, IngredientEdit>

function editsKey(jobId: string) {
  return `chopframe:ingredient-edits:${jobId}`
}

function readEdits(jobId: string): IngredientEdits {
  if (typeof window === 'undefined' || !jobId) return {}
  try {
    const raw = window.localStorage.getItem(editsKey(jobId))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as IngredientEdits
  } catch {
    return {}
  }
}

function writeEdits(jobId: string, edits: IngredientEdits) {
  if (typeof window === 'undefined' || !jobId) return
  window.localStorage.setItem(editsKey(jobId), JSON.stringify(edits))
}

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
  if (status === 'failed' || status === 'expired') return 'failed'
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
  const navigate = useNavigate()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [failedPlayback, setFailedPlayback] = useState<string | null>(null)
  const [editOverrides, setEditOverrides] = useState<
    Record<string, IngredientEdits>
  >({})
  const storedEdits = useMemo(() => (jobId ? readEdits(jobId) : {}), [jobId])
  const edits = editOverrides[jobId] ?? storedEdits

  const historyQuery = useQuery({
    queryKey: ['history', jobId],
    queryFn: () => getHistory(jobId),
    enabled: !!jobId,
  })

  const token = historyQuery.data?.jobAccessToken
  const jobQuery = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => getJobStatus(jobId, token),
    enabled: !!jobId && historyQuery.isSuccess,
    refetchInterval: (query) => {
      const data = query.state.data
      if (query.state.error) return false
      return data?.status === 'processing' || data?.status === 'pending'
        ? 2000
        : false
    },
    retry: (count, error) => {
      if (error instanceof ApiError && error.status && error.status < 500)
        return false
      return count < 2
    },
  })

  const job = jobQuery.data
  const uiStage = job ? stageFor(job.status, job.stage) : 'upload'
  const done = job?.status === 'completed'
  const expired = job?.status === 'expired'
  const failed = job?.status === 'failed' || expired

  const recipeQuery = useQuery({
    queryKey: ['recipe', jobId],
    queryFn: () => getRecipe(jobId, token),
    enabled: !!jobId && done && historyQuery.isSuccess,
    retry: (count, error) =>
      count < 2 &&
      error instanceof ApiError &&
      (!error.status || error.status === 409 || error.status >= 500),
  })

  useEffect(() => {
    if (!jobId || !job) return
    void patchHistory(jobId, {
      status: job.status === 'pending' ? 'processing' : job.status,
      error:
        job.status === 'failed' || job.status === 'expired'
          ? (job.message ?? 'Processing failed.')
          : undefined,
      updatedAt: new Date().toISOString(),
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
    const err = historyQuery.error ?? jobQuery.error ?? recipeQuery.error
    if (!err) return null
    if (err instanceof ApiError) return err.message
    return 'Could not read the job or recipe. Please retry.'
  }, [historyQuery.error, jobQuery.error, recipeQuery.error])

  const remaining = historyQuery.data?.remainingUploads
  const history: HistoryRecord | null = historyQuery.data ?? null

  function downloadRecipe() {
    const recipe = recipeQuery.data
    if (!recipe) return
    const payload = {
      ...recipe,
      playbackUrl: undefined,
      ingredients: recipe.ingredients.map((ingredient, i) => ({
        ...ingredient,
        ...edits[String(i)],
      })),
    }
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

  function updateEdit(
    index: number,
    field: 'quantity' | 'unit',
    value: string,
  ) {
    const key = String(index)
    const base = editOverrides[jobId] ?? storedEdits
    const ingredient = recipeQuery.data?.ingredients[index]
    const current = base[key] ?? {
      quantity: String(ingredient?.quantity ?? ''),
      unit: ingredient?.unit ?? '',
    }
    const next = { ...base, [key]: { ...current, [field]: value } }
    setEditOverrides((prev) => ({ ...prev, [jobId]: next }))
    writeEdits(jobId, next)
  }

  function seekTo(seconds: number) {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    void video.play().catch(() => {})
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
            Daily uploads remaining after this upload: {remaining}
          </p>
        )}
      </div>

      {errorMessage && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Problem loading job</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
          <Button
            onClick={() =>
              void (
                historyQuery.error
                  ? historyQuery
                  : jobQuery.error
                    ? jobQuery
                    : recipeQuery
              ).refetch()
            }
          >
            Retry
          </Button>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Status</CardTitle>
          <CardDescription>
            {job?.message ??
              (job
                ? expired
                  ? 'Expired'
                  : labelFor(uiStage)
                : historyQuery.isLoading || jobQuery.isLoading
                  ? 'Loading job status...'
                  : 'Waiting for status.')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            {STAGES.map((s, i) => {
              const current = stageIndex(uiStage)
              const isDone = failed
                ? i < STAGES.findIndex((s) => s.key === job?.stage)
                : i < current || (uiStage === 'completed' && i <= 4)
              const isCurrent = !!job && i === current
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
                      <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <span>{i + 1}</span>
                    )}
                  </span>
                  <span className={isCurrent ? 'font-heading' : ''}>
                    {s.key === 'completed' && failed
                      ? expired
                        ? 'Expired'
                        : 'Failed'
                      : s.label}
                  </span>
                  {isCurrent && (
                    <span className="text-foreground/70">
                      ({expired ? 'Expired' : labelFor(uiStage)})
                    </span>
                  )}
                </div>
              )
            })}
          </div>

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
          <AlertTitle>
            {expired ? 'Recipe job expired' : 'Recipe generation failed'}
          </AlertTitle>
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

      {done && recipeQuery.data && (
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

            {recipeQuery.data.playbackUrl && (
              <div className="space-y-2">
                <h2 className="text-xl">Video</h2>
                <video
                  ref={videoRef}
                  controls
                  playsInline
                  preload="metadata"
                  src={recipeQuery.data.playbackUrl}
                  onError={(event) =>
                    setFailedPlayback(event.currentTarget.src)
                  }
                  className="w-full border-2 border-border bg-black shadow-shadow"
                >
                  <track kind="captions" />
                </video>
                {failedPlayback === recipeQuery.data.playbackUrl && (
                  <div role="alert">
                    Video unavailable. The playback link may have expired.
                    <Button
                      disabled={recipeQuery.isFetching}
                      onClick={async () => {
                        const result = await recipeQuery.refetch()
                        if (result.isSuccess) {
                          setFailedPlayback(null)
                          videoRef.current?.load()
                        }
                      }}
                    >
                      Refresh video link
                    </Button>
                  </div>
                )}
                <p className="text-sm text-foreground/70">
                  Use step timestamps to jump to moments.
                </p>
              </div>
            )}

            <div>
              <h2 className="text-xl mb-3">Ingredients</h2>
              <ul className="space-y-2">
                {recipeQuery.data.ingredients.map((ing, i) => {
                  const edit = edits[String(i)]
                  const quantity =
                    edit?.quantity ??
                    (ing.quantity === null ? '' : String(ing.quantity))
                  const unit = edit?.unit ?? ing.unit ?? ''
                  const uncertain = ing.measurementStatus !== 'stated'
                  const edited =
                    !!edit && (edit.quantity !== '' || edit.unit !== '')
                  return (
                    <li
                      key={i}
                      className="border-2 border-border bg-secondary-background p-3 shadow-shadow"
                    >
                      <div className="font-heading">{ing.name}</div>
                      <div className="text-sm">
                        {[quantity, unit].filter((v) => v !== '').join(' ') ||
                          'Amount unknown'}
                        {' · '}
                        <span className="uppercase">
                          {ing.measurementStatus}
                        </span>
                        {edited ? ' · edited locally' : ''}
                      </div>
                      {ing.originalText && (
                        <div className="text-sm text-foreground/70">
                          “{ing.originalText}”
                        </div>
                      )}
                      {uncertain && (
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <label className="text-sm">
                            <span className="mb-1 block font-base">
                              Quantity
                            </span>
                            <Input
                              value={quantity}
                              onChange={(e) =>
                                updateEdit(i, 'quantity', e.target.value)
                              }
                              inputMode="decimal"
                              placeholder="Quantity"
                              aria-label={`${ing.name} quantity`}
                            />
                          </label>
                          <label className="text-sm">
                            <span className="mb-1 block font-base">Unit</span>
                            <Input
                              value={unit}
                              onChange={(e) =>
                                updateEdit(i, 'unit', e.target.value)
                              }
                              placeholder="Unit"
                              aria-label={`${ing.name} unit`}
                            />
                          </label>
                        </div>
                      )}
                    </li>
                  )
                })}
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
                      {typeof step.timestampSeconds === 'number' ? (
                        recipeQuery.data.playbackUrl ? (
                          <button
                            type="button"
                            className="underline underline-offset-4 font-base min-h-11 sm:min-h-0"
                            onClick={() =>
                              seekTo(step.timestampSeconds as number)
                            }
                          >
                            Jump to {formatTime(step.timestampSeconds)}
                          </button>
                        ) : (
                          <span>
                            Timestamp: {formatTime(step.timestampSeconds)}{' '}
                            (video unavailable)
                          </span>
                        )
                      ) : (
                        <span>Timestamp: not available</span>
                      )}
                      {step.visualCue ? ` · Cue: ${step.visualCue}` : ''}
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button onClick={downloadRecipe}>Download recipe JSON</Button>
              <Button variant="neutral" onClick={() => navigate('/upload')}>
                Upload another
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!recipeQuery.data && (
        <div>
          <Button variant="neutral" onClick={() => navigate('/upload')}>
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
