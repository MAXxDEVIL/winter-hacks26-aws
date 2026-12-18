import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UploadPage from './UploadPage'

const runUploadFlow = vi.fn()

vi.mock('../features/upload/uploadFlow', () => ({
  runUploadFlow: (...args: unknown[]) => runUploadFlow(...args),
  validateVideoFile: (file: File) =>
    file.type.startsWith('video/') ? null : 'Choose a video file.',
}))

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/upload']}>
      <Routes>
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/jobs/:jobId" element={<h1>Job page</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('UploadPage', () => {
  beforeEach(() => {
    runUploadFlow.mockReset()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:video')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })

  it('shows selected file and uploads it', async () => {
    runUploadFlow.mockResolvedValue('job-123')
    const user = userEvent.setup()
    renderPage()

    const input = screen.getByLabelText(/Video file/i)
    const file = new File(['video'], 'dinner.mp4', { type: 'video/mp4' })
    await user.upload(input, file)

    expect(screen.getByText('dinner.mp4')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Generate recipe' }))

    expect(runUploadFlow).toHaveBeenCalled()
    expect(
      await screen.findByRole('heading', { name: 'Job page' }),
    ).toBeVisible()
  })

  it('shows validation error for non-video file', async () => {
    renderPage()
    const input = screen.getByLabelText(/Video file/i)
    const file = new File(['nope'], 'notes.txt', { type: 'text/plain' })
    fireEvent.change(input, { target: { files: [file] } })

    expect(screen.getByRole('alert')).toHaveTextContent('Upload problem')
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a video file.')
    expect(runUploadFlow).not.toHaveBeenCalled()
  })
})
