import { Link } from 'react-router'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export default function NotFoundPage() {
  return (
    <section className="intro">
      <Card>
        <CardHeader>
          <CardTitle>Page not found</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>That page does not exist.</p>
          <Link
            to="/"
            className="inline-flex min-h-10 items-center justify-center rounded-base border-2 border-border bg-secondary-background px-4 py-2 font-base shadow-shadow"
          >
            Go home
          </Link>
        </CardContent>
      </Card>
    </section>
  )
}
