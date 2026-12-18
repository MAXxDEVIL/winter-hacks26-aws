export type LocalJobStatus =
  'uploading' | 'processing' | 'completed' | 'failed' | 'expired'

export type HistoryRecord = {
  jobId: string
  jobAccessToken?: string
  remainingUploads?: number
  title: string
  createdAt: string
  updatedAt: string
  status: LocalJobStatus
  videoName?: string
  durationSec?: number
  sizeBytes?: number
  recipeId?: string
  error?: string
}

const DB_NAME = 'chopframe'
const STORE = 'history'
const VERSION = 1
const LS_KEY = 'chopframe:history'

function hasIndexedDb() {
  return typeof indexedDB !== 'undefined'
}

function readLocal(): HistoryRecord[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(LS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as HistoryRecord[]) : []
  } catch {
    return []
  }
}

function writeLocal(records: HistoryRecord[]) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(LS_KEY, JSON.stringify(records))
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'jobId' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'))
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const store = tx.objectStore(STORE)
      const req = fn(store)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () =>
        reject(req.error ?? new Error('IndexedDB request failed'))
    })
  } finally {
    db.close()
  }
}

export async function listHistory(): Promise<HistoryRecord[]> {
  if (!hasIndexedDb()) {
    return readLocal().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }
  try {
    const records = await withStore<HistoryRecord[]>(
      'readonly',
      (store) => store.getAll() as IDBRequest<HistoryRecord[]>,
    )
    return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  } catch {
    return readLocal().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }
}

export async function getHistory(jobId: string): Promise<HistoryRecord | null> {
  if (!hasIndexedDb()) {
    return readLocal().find((r) => r.jobId === jobId) ?? null
  }
  try {
    const record = await withStore<HistoryRecord | undefined>(
      'readonly',
      (store) => store.get(jobId) as IDBRequest<HistoryRecord | undefined>,
    )
    return record ?? null
  } catch {
    return readLocal().find((r) => r.jobId === jobId) ?? null
  }
}

export async function saveHistory(record: HistoryRecord): Promise<void> {
  if (!hasIndexedDb()) {
    const all = readLocal().filter((r) => r.jobId !== record.jobId)
    all.push(record)
    writeLocal(all)
    return
  }
  try {
    await withStore('readwrite', (store) => store.put(record))
  } catch {
    const all = readLocal().filter((r) => r.jobId !== record.jobId)
    all.push(record)
    writeLocal(all)
  }
}

export async function patchHistory(
  jobId: string,
  patch: Partial<HistoryRecord>,
): Promise<HistoryRecord | null> {
  const current = await getHistory(jobId)
  if (!current) return null
  const next: HistoryRecord = {
    ...current,
    ...patch,
    jobId: current.jobId,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  }
  await saveHistory(next)
  return next
}

export async function deleteHistory(jobId: string): Promise<void> {
  if (!hasIndexedDb()) {
    writeLocal(readLocal().filter((r) => r.jobId !== jobId))
    return
  }
  try {
    await withStore('readwrite', (store) => store.delete(jobId))
  } catch {
    writeLocal(readLocal().filter((r) => r.jobId !== jobId))
  }
}
