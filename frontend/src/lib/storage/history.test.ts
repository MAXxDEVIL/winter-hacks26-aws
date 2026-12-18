import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteHistory,
  getHistory,
  listHistory,
  patchHistory,
  saveHistory,
} from './history'

describe('history store', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves, lists, patches, and deletes records', async () => {
    await saveHistory({
      jobId: 'job-1',
      title: 'Soup',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      status: 'uploading',
    })

    expect((await getHistory('job-1'))?.title).toBe('Soup')
    await patchHistory('job-1', {
      status: 'processing',
      updatedAt: '2026-01-01T00:01:00.000Z',
    })
    const listed = await listHistory()
    expect(listed[0]?.status).toBe('processing')

    await deleteHistory('job-1')
    expect(await getHistory('job-1')).toBeNull()
  })
})
