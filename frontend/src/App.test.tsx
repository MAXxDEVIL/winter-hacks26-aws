import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App'

it('renders an accessible application entry point without claiming video tools are ready', async () => {
  render(<App />)
  expect(screen.getByRole('main')).toBeInTheDocument()
  expect(
    await screen.findByRole('heading', {
      level: 1,
      name: /Turn cooking videos into recipes you can use/i,
    }),
  ).toBeVisible()
  expect(screen.getByRole('link', { name: /Upload a video/i })).toBeVisible()
})
