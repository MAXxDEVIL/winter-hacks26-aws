import type { ComponentProps } from 'react'

export function BrutalCard({
  className = '',
  ...props
}: ComponentProps<'div'>) {
  return <div className={`brutal-card ${className}`} {...props} />
}
