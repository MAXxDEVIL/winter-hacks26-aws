import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'
import { AppProviders } from './app/providers/AppProviders'

it('renders the Chopframe entry point', async () => {
  render(
    <AppProviders>
      <App />
    </AppProviders>,
  )
  expect(screen.getByRole('heading', { name: /Turn cooking videos/i })).toBeVisible()
  expect(screen.getByRole('link', { name: /Start a recipe/i })).toBeVisible()
})
