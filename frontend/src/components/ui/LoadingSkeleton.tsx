export function LoadingSkeleton({
  label = 'Loading page',
}: {
  label?: string
}) {
  return (
    <div role="status" className="loading-panel">
      <span>{label}</span>
      <div className="skeleton-line" aria-hidden="true" />
      <div className="skeleton-line" aria-hidden="true" />
    </div>
  )
}
