import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'
import { AppProviders } from './app/providers/AppProviders'

it('renders an accessible application entry point without claiming video tools are ready', async () => {
  render(
    <AppProviders>
      <App />
    </AppProviders>,
  )
  expect(screen.getByRole('main')).toBeInTheDocument()
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: /Turn cooking videos into recipes you can use/i,
    }),
  ).toBeVisible()
  expect(screen.getByRole('button', { name: /Upload a video/i })).toBeVisible()
})
