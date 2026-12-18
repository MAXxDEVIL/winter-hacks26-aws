import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import JobPage from './JobPage'

const getJobStatus = vi.fn()
const getRecipe = vi.fn()
const patchHistory = vi.fn()
const getHistory = vi.fn()

vi.mock('../lib/api', async () => {
  const actual =
    await vi.importActual<typeof import('../lib/api')>('../lib/api')
  return {
    ...actual,
    getJobStatus: (...args: unknown[]) => getJobStatus(...args),
    getRecipe: (...args: unknown[]) => getRecipe(...args),
  }
})

vi.mock('../lib/storage/history', () => ({
  getHistory: (...args: unknown[]) => getHistory(...args),
  patchHistory: (...args: unknown[]) => patchHistory(...args),
}))

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/jobs/job-1']}>
        <Routes>
          <Route path="/jobs/:jobId" element={<JobPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('JobPage', () => {
  beforeEach(() => {
    getJobStatus.mockReset()
    getRecipe.mockReset()
    patchHistory.mockReset()
    getHistory.mockReset()
    getHistory.mockResolvedValue({
      jobId: 'job-1',
      title: 'Saved job',
      status: 'processing',
      createdAt: '',
      updatedAt: '',
    })
    patchHistory.mockResolvedValue(null)
  })

  it('polls status and renders recipe when completed', async () => {
    getJobStatus.mockResolvedValue({
      jobId: 'job-1',
      status: 'completed',
      stage: 'recipe_generation',
      progressPercent: 100,
      message: 'Done',
      updatedAt: new Date().toISOString(),
    })
    getRecipe.mockResolvedValue({
      jobId: 'job-1',
      title: 'Mock Pancakes',
      summary: 'Tasty',
      ingredients: [
        {
          name: 'Egg',
          quantity: 2,
          unit: null,
          measurementStatus: 'stated',
          originalText: '2 eggs',
        },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: 'Mix.',
          timestampSeconds: 5,
          visualCue: null,
        },
      ],
      playbackUrl: null,
      warnings: [],
    })

    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Mock Pancakes' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Egg')).toBeInTheDocument()
    expect(screen.getByText('Mix.')).toBeInTheDocument()
    await waitFor(() => expect(getRecipe).toHaveBeenCalled())
  })
})
