import { describe, expect, it, beforeEach } from 'vitest'
import { getGuestId } from './guestId'

describe('guestId', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('creates and persists a guest id', () => {
    const first = getGuestId()
    const second = getGuestId()
    expect(first).toBeTruthy()
    expect(second).toBe(first)
  })
})
