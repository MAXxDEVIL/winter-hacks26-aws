const KEY = 'chopframe:guest-id'

let sessionId: string | undefined

export function getGuestId(): string {
  try {
    const existing = window.localStorage.getItem(KEY)
    if (
      existing &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(existing)
    )
      return existing
    const id = crypto.randomUUID()
    window.localStorage.setItem(KEY, id)
    return id
  } catch {
    return (sessionId ??= crypto.randomUUID())
  }
}
