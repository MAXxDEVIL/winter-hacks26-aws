import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UploadPage from './UploadPage'

const runUploadFlow = vi.fn()
const readVideoMeta = vi.fn()
const canCompressInBrowser = vi.fn()
const compressVideoFile = vi.fn()

vi.mock('../features/upload/uploadFlow', () => ({
  runUploadFlow: (...args: unknown[]) => runUploadFlow(...args),
  validateVideoFile: (file: File) =>
    file.type.startsWith('video/') ? null : 'Choose a video file.',
  validateVideoMeta: () => null,
  validateReadyForUpload: (
    file: File,
    meta: { durationSec: number; width: number; height: number } | null,
  ) => {
    if (!file.type.startsWith('video/')) return 'Choose a video file.'
    if (meta && meta.durationSec > 240) return 'Video is too long.'
    if (file.size > 200 * 1024 * 1024) return 'Compress it before uploading.'
    return null
  },
  needsCompression: (file: File) => file.size > 200 * 1024 * 1024,
}))

vi.mock('../lib/media/videoMeta', () => ({
  readVideoMeta: (...args: unknown[]) => readVideoMeta(...args),
}))

vi.mock('../lib/media/compressVideo', () => ({
  canCompressInBrowser: (...args: unknown[]) => canCompressInBrowser(...args),
  compressVideoFile: (...args: unknown[]) => compressVideoFile(...args),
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
    readVideoMeta.mockReset()
    canCompressInBrowser.mockReset()
    compressVideoFile.mockReset()
    readVideoMeta.mockResolvedValue({
      durationSec: 30,
      width: 1280,
      height: 720,
    })
    canCompressInBrowser.mockResolvedValue({ ok: true })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:video')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })

  it('shows selected file and uploads it after confirmation', async () => {
    runUploadFlow.mockResolvedValue({ jobId: 'job-123', remainingUploads: 2 })
    const user = userEvent.setup()
    renderPage()

    const input = screen.getByLabelText(/Video file/i)
    const file = new File(['video'], 'dinner.mp4', { type: 'video/mp4' })
    await user.upload(input, file)

    const video = document.querySelector('video') as HTMLVideoElement
    Object.defineProperty(video, 'duration', { value: 30, configurable: true })
    fireEvent.loadedMetadata(video)
    await waitFor(() => expect(readVideoMeta).toHaveBeenCalled())

    expect(screen.getByText('dinner.mp4')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getAllByText(/Ready to upload/i).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Upload video' }))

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
