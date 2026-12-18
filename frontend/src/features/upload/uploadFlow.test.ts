import { describe, expect, it } from 'vitest'
import { MAX_UPLOAD_BYTES } from '../../lib/media/limits'
import { needsCompression, validateReadyForUpload } from './uploadFlow'

function file(size: number, type = 'video/mp4', name = 'clip.mp4'): File {
  return new File([new Uint8Array(size)], name, { type })
}

describe('uploadFlow compression gate', () => {
  it('needs compression when file exceeds upload limit', () => {
    expect(needsCompression(file(MAX_UPLOAD_BYTES + 1))).toBe(true)
    expect(needsCompression(file(MAX_UPLOAD_BYTES))).toBe(false)
  })

  it('blocks upload when file is still too large', () => {
    expect(validateReadyForUpload(file(MAX_UPLOAD_BYTES + 1))).toMatch(
      /Compress/i,
    )
    expect(validateReadyForUpload(file(1024))).toBeNull()
  })
})
