/* Home / landing — simple entry point to upload or record a cooking video */
import { Link } from 'react-router'
import { Play, Camera, ArrowRight } from 'lucide-react'

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-[var(--color-bg)] text-[var(--color-ink)]">
      <div className="max-w-[720px] w-full text-center space-y-8">
        <div className="inline-flex items-center gap-2 radius-pill bg-[var(--color-surface)] px-4 py-2 clay-shadow">
          <Camera className="size-5 text-forest" />
          <span className="text-sm font-semibold text-forest">Record or upload video</span>
        </div>

        <h1 className="text-3xl md:text-4xl font-bold tracking-tight leading-snug clay-reveal clay-reveal-delay-1">
          Turn cooking videos<br />
          into recipes
        </h1>

        <p className="text-lg text-muted max-w-[480px] mx-auto leading-relaxed clay-reveal clay-reveal-delay-2">
          Record a cooking clip or upload an MP4. We’ll pull out the
          ingredients, instructions, and timestamps you can jump back to.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center items-center clay-reveal clay-reveal-delay-3">
          <Link
            to="/upload"
            className="flex-1 sm:flex-none w-[320px] radius-pill bg-forest text-white clay-shadow-green px-8 py-4 text-lg font-semibold hover:bg-forest-hover hover:shadow-none active:translate-y-[2px] active:scale-[0.98] active:clay-shadow-inset flex items-center justify-center gap-2"
          >
            <ArrowRight className="size-5" /> Start a recipe
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-muted text-sm pt-8 clay-reveal clay-reveal-delay-2">
          <div className="flex flex-col items-center gap-2 clay-chip">
            <Play className="size-6 clay-chip-icon" />
            <span>MP4 / MOV / WebM</span>
          </div>
          <div className="flex flex-col items-center gap-2 clay-chip">
            <Camera className="size-6 clay-chip-icon" />
            <span>Camera recording</span>
          </div>
          <div className="flex flex-col items-center gap-2 clay-chip">
            <span className="size-6 clay-chip-icon">⏱</span>
            <span>Timestamps</span>
          </div>
        </div>
      </div>
    </div>
  );
}