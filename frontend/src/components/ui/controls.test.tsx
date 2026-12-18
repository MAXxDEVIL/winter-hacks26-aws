import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './button'
import { Input } from './input'
import { Alert, AlertDescription, AlertTitle } from './alert'

describe('neobrutalism components', () => {
  it('renders a button with visible text and focus target', async () => {
    const user = userEvent.setup()
    render(<Button>Replace video</Button>)
    const button = screen.getByRole('button', { name: 'Replace video' })
    await user.tab()
    expect(button).toHaveFocus()
  })

  it('keeps input label and error message associated', () => {
    render(
      <div>
        <label htmlFor="qty">Quantity</label>
        <Input id="qty" aria-invalid={true} aria-describedby="qty-error" />
        <p id="qty-error" role="alert">
          Enter a quantity
        </p>
      </div>,
    )

    expect(screen.getByLabelText('Quantity')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a quantity')
  })

  it('renders alert content and action', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(
      <Alert>
        <AlertTitle>Upload failed</AlertTitle>
        <AlertDescription>
          <p>Connection lost.</p>
          <Button onClick={onRetry}>Try again</Button>
        </AlertDescription>
      </Alert>,
    )

    expect(screen.getByText('Upload failed')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
