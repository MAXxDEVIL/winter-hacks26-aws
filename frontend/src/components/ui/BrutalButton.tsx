import type { ComponentProps } from 'react'

type Props = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary'
}

export function BrutalButton({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: Props) {
  return (
    <button
      type={type}
      className={`brutal-button brutal-button--${variant} ${className}`}
      {...props}
    />
  )
}
