import { describe, expect, it } from 'vitest'
import { assertApiBaseUrl, env } from './env'

describe('env', () => {
  it('rejects a missing API base URL regardless of local configuration', () => {
    const original = env.VITE_API_BASE_URL
    try {
      env.VITE_API_BASE_URL = ''
      expect(() => assertApiBaseUrl()).toThrow(/VITE_API_BASE_URL/)
    } finally {
      env.VITE_API_BASE_URL = original
    }
  })
})
