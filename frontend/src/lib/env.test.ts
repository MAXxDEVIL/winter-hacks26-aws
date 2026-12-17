import { describe, expect, it } from 'vitest'
import { assertApiBaseUrl } from './env'

describe('env', () => {
  it('allows missing API base URL in test defaults (mock mode off by default)', () => {
    // In test env, VITE_USE_MOCK_API defaults false and API URL is empty.
    // assertApiBaseUrl should throw when API URL missing.
    expect(() => assertApiBaseUrl()).toThrow(/VITE_API_BASE_URL/)
  })
})
