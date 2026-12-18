import { Link } from 'react-router'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default function HomePage() {
  return (
    <section className="intro">
      <p className="eyebrow">FROM FOOTAGE TO FLAVOUR</p>
      <h1>Video to structured recipe</h1>
      <p className="intro-copy">
        Upload a cooking video. Get ingredients, steps, and timestamps in one
        place.
      </p>
      <Link
        to="/upload"
        className="inline-flex min-h-11 items-center justify-center rounded-base border-2 border-border bg-main px-8 py-2 font-base text-main-foreground shadow-shadow hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none"
      >
        Go to upload
      </Link>
      <Card className="mt-8">
        <CardHeader>
          <CardTitle>Ready when you are</CardTitle>
          <CardDescription>
            Keep the flow simple: upload, process, cook.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p>CHOPFRAME keeps the upload flow front and center.</p>
        </CardContent>
      </Card>
    </section>
  )
}
