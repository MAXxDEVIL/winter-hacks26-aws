/* eslint-disable react-refresh/only-export-components */
import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'

import * as React from 'react'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-pill text-[var(--text-button)] font-bold ring-offset-surface transition-all gap-2 [&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:shrink-0 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 motion-reduce:transition-none clay-btn continue-btn',
  {
    variants: {
      variant: {
        default:
          'text-white bg-forest clay-shadow-green hover:bg-forest-pressed hover:shadow-none active:translate-y-[2px] active:scale-[0.98] active:clay-shadow-green-inset',
        noShadow: 'text-ink bg-surface',
        neutral:
          'text-ink bg-surface clay-shadow hover:bg-forest/10 active:translate-y-[2px] active:scale-[0.98] active:clay-shadow-inset',
        outline:
          'text-ink bg-surface clay-shadow-inset hover:bg-forest/10 hover:text-forest active:translate-y-[2px] active:scale-[0.98] active:clay-shadow-inset',
        reverse:
          'text-white bg-forest clay-shadow-green hover:shadow-none active:translate-y-[2px] active:scale-[0.98] active:clay-shadow-green-inset',
      },
      size: {
        default: 'h-14 px-6',
        xs: 'h-8 gap-1.5 px-2.5 text-xs [&_svg]:size-3.5',
        sm: 'h-9 px-3',
        lg: 'h-11 px-8',
        icon: 'size-12',
        'icon-xs': 'size-8 [&_svg]:size-3.5',
        'icon-sm': 'size-9',
        'icon-lg': 'size-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<typeof ButtonPrimitive> &
  VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }