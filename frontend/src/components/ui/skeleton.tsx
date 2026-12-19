import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        'animate-pulse motion-reduce:animate-none rounded-card bg-surface clay-shadow-inset',
        className,
      )}
      {...props}
    />
  )
}

export { Skeleton }