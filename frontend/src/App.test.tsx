import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'

it('renders an accessible application entry point without claiming video tools are ready', async () => {
  render(<App />)
  expect(screen.getByRole('main')).toBeInTheDocument()
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: /From footage\s*to flavour/,
    }),
  ).toBeVisible()
  expect(screen.getByText(/Video tools are being built/)).toBeVisible()
})
