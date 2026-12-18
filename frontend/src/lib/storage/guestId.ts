const KEY = 'chopframe:guest-id'

function fallbackId() {
  return `guest-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function getGuestId(): string {
  if (typeof window === 'undefined') return fallbackId()
  try {
    const existing = window.localStorage.getItem(KEY)
    if (existing) return existing
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : fallbackId()
    window.localStorage.setItem(KEY, id)
    return id
  } catch {
    return fallbackId()
  }
}
