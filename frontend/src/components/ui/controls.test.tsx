import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { BrutalButton } from './BrutalButton'
import { BrutalInput } from './BrutalInput'
import { ErrorPanel } from './ErrorPanel'

it('does not submit a form unless explicitly configured', async () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault())
  render(
    <form onSubmit={submit}>
      <BrutalButton>Replace video</BrutalButton>
    </form>,
  )
  await userEvent.click(screen.getByRole('button'))
  expect(submit).not.toHaveBeenCalled()
})

it('associates labels, hints, and errors without duplicate IDs', () => {
  render(
    <>
      <BrutalInput
        label="Quantity"
        hint="Fractions are accepted"
        error="Enter a quantity"
      />
      <BrutalInput label="Unit" />
    </>,
  )
  const quantity = screen.getByRole('textbox', { name: 'Quantity' })
  expect(quantity).toHaveAccessibleDescription(
    'Fractions are accepted Enter a quantity',
  )
  expect(quantity).toHaveAttribute('aria-invalid', 'true')
  expect(quantity.id).not.toBe(screen.getByRole('textbox', { name: 'Unit' }).id)
})

it('supports keyboard retry and omits unavailable recovery actions', async () => {
  const retry = vi.fn()
  const { rerender } = render(
    <ErrorPanel
      title="Upload failed"
      message="Connection lost."
      onRetry={retry}
    />,
  )
  await userEvent.tab()
  await userEvent.keyboard('{Enter}')
  expect(retry).toHaveBeenCalledOnce()
  rerender(<ErrorPanel title="Upload failed" message="Connection lost." />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
