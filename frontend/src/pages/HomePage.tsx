import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { deleteHistory, listHistory } from '../lib/storage/history'
import type { HistoryRecord } from '../lib/storage/history'

let uploadPrefetched = false
function prefetchUpload() {
  if (uploadPrefetched) return
  uploadPrefetched = true
  void import('./UploadPage')
}

function statusLabel(status: HistoryRecord['status']): string {
  if (status === 'uploading') return 'Uploading'
  if (status === 'processing') return 'Processing'
  if (status === 'completed') return 'Completed'
  if (status === 'expired') return 'Expired'
  return 'Failed'
}

const STEPS = [
  {
    title: 'Record or upload',
    body: 'Use your camera or pick a cooking video. Up to 4 minutes.',
  },
  {
    title: 'Compress locally',
    body: 'Large videos get compressed in your browser before upload.',
  },
  {
    title: 'Cook from structure',
    body: 'Get ingredients, steps, and timestamps you can actually use.',
  },
] as const

export default function HomePage() {
  const queryClient = useQueryClient()
  const historyQuery = useQuery({
    queryKey: ['history'],
    queryFn: listHistory,
    staleTime: 0,
  })
  const items = historyQuery.data ?? []

  async function remove(jobId: string) {
    await deleteHistory(jobId)
    for (const key of ['history', 'job', 'recipe']) {
      queryClient.removeQueries({ queryKey: [key, jobId] })
    }
    await queryClient.invalidateQueries({ queryKey: ['history'] })
  }

  return (
    <div className="space-y-10">
      <section className="max-w-[900px]">
        <p className="eyebrow">FROM FOOTAGE TO FLAVOUR</p>
        <h1>Turn cooking videos into recipes you can use.</h1>
        <p className="intro-copy">
          Record or upload a cooking video. CHOPFRAME extracts ingredients,
          steps, and timestamps — no account needed.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            size="lg"
            className="min-h-11"
            render={
              <Link
                to="/upload"
                onFocus={prefetchUpload}
                onMouseEnter={prefetchUpload}
                onPointerDown={prefetchUpload}
              />
            }
            nativeButton={false}
          >
            Upload a video
          </Button>
          <p className="text-sm font-base text-foreground/80">
            Guest mode · 3 uploads/day · 4 min max
          </p>
        </div>
      </section>

      <section aria-label="How it works" className="grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <Card key={step.title}>
            <CardHeader>
              <p className="eyebrow">0{index + 1}</p>
              <CardTitle>{step.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm">{step.body}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Recent recipes</CardTitle>
          <CardDescription>
            Saved locally in this browser. Pending jobs can be reopened.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 min-h-[120px]">
          {historyQuery.isPending && (
            <div
              className="border-2 border-border bg-secondary-background p-4 shadow-shadow space-y-2"
              aria-hidden="true"
            >
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          )}
          {!historyQuery.isPending && items.length === 0 && (
            <div className="border-2 border-border bg-background p-4">
              <p className="font-heading">No recipes yet</p>
              <p className="mt-1 text-sm text-foreground/80">
                Your uploaded jobs will show up here.
              </p>
            </div>
          )}
          {!historyQuery.isPending &&
            items.map((item) => (
              <div
                key={item.jobId}
                className="border-2 border-border bg-secondary-background p-3 shadow-shadow space-y-2"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-heading break-words">
                      {item.title || 'Untitled recipe'}
                    </p>
                    <p className="text-sm text-foreground/70 break-all">
                      {item.jobId}
                    </p>
                    <p className="text-sm">
                      {statusLabel(item.status)} ·{' '}
                      {new Date(item.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      to={`/jobs/${item.jobId}`}
                      className={buttonVariants({
                        variant: 'neutral',
                        size: 'sm',
                      })}
                    >
                      Open
                    </Link>
                    <Button
                      variant="neutral"
                      size="sm"
                      onClick={() => void remove(item.jobId)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </div>
            ))}
        </CardContent>
      </Card>
    </div>
  )
}
