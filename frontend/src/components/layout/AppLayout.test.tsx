import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, it, vi } from 'vitest'
import AppLayout from './AppLayout'

it('closes the menu with Escape and restores focus to its toggle', async () => {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <AppLayout />
    </MemoryRouter>,
  )
  const toggle = screen.getByRole('button', { name: 'Menu' })
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await user.tab()
  await user.keyboard('{Escape}')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveFocus()
})

it('closes navigation and focuses main content after a route change', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<h1>Home</h1>} />
          <Route path="upload" element={<h1>Upload</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  await user.click(screen.getByRole('button', { name: 'Menu' }))
  await user.click(screen.getByRole('button', { name: 'Upload video' }))
  expect(screen.getByRole('heading', { name: 'Upload' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  expect(screen.getByRole('main')).toHaveFocus()
})
