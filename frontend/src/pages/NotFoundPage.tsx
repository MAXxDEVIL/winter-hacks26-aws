/* Not found — simple, friendly fallback */
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-[var(--color-bg)] text-[var(--color-ink)]">
      <div className="max-w-[480px] w-full text-center space-y-6">
        <div className="text-6xl">🍳</div>
        <h1 className="text-2xl font-bold">That page isn’t here</h1>
        <p className="text-muted">
          We couldn’t find what you were looking for. Start a new recipe below.
        </p>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 radius-lg bg-forest text-white px-6 py-3 font-semibold shadow-soft hover:bg-forest-hover transition-colors active:scale-[0.98]"
        >
          <ArrowLeft className="size-4 mr-2" /> Start a recipe
        </Link>
      </div>
    </div>
  );
}
