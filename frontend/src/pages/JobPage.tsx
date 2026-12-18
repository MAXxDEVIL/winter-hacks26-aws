import { useParams } from 'react-router'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default function JobPage() {
  const { jobId } = useParams()
  return (
    <section className="intro">
      <p className="eyebrow">KITCHEN ORDER TICKET</p>
      <h1>Processing</h1>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Job created</CardTitle>
          <CardDescription>Polling and recipe view come next.</CardDescription>
        </CardHeader>
        <CardContent>
          <p>
            Job <strong className="break-all">{jobId}</strong> was created.
            Status polling and the recipe view are not built yet.
          </p>
        </CardContent>
      </Card>
    </section>
  )
}
