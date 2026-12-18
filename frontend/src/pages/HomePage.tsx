import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { deleteHistory, listHistory } from '../lib/storage/history'
import type { HistoryRecord } from '../lib/storage/history'

function statusLabel(status: HistoryRecord['status']): string {
  if (status === 'uploading') return 'Uploading'
  if (status === 'processing') return 'Processing'
  if (status === 'completed') return 'Completed'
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
  const [items, setItems] = useState<HistoryRecord[]>([])

  async function refresh() {
    setItems(await listHistory())
  }

  useEffect(() => {
    let active = true
    void listHistory().then((next) => {
      if (active) setItems(next)
    })
    return () => {
      active = false
    }
  }, [])

  async function remove(jobId: string) {
    await deleteHistory(jobId)
    await refresh()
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
          <Link
            to="/upload"
            className="inline-flex min-h-11 items-center justify-center rounded-base border-2 border-border bg-main px-8 py-2 font-base text-main-foreground shadow-shadow hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none"
          >
            Upload a video
          </Link>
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
        <CardContent className="space-y-3">
          {items.length === 0 && (
            <div className="border-2 border-border bg-background p-4">
              <p className="font-heading">No recipes yet</p>
              <p className="mt-1 text-sm text-foreground/80">
                Your uploaded jobs will show up here.
              </p>
            </div>
          )}
          {items.map((item) => (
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
                    className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-base border-2 border-border bg-secondary-background px-3 text-sm font-base text-foreground shadow-shadow hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none"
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
