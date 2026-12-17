import { BrutalButton } from './BrutalButton'

export function ErrorPanel({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="error-panel" role="alert">
      <h2>{title}</h2>
      <p>{message}</p>
      {onRetry && <BrutalButton onClick={onRetry}>Try again</BrutalButton>}
    </div>
  )
}
