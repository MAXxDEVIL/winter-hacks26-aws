import { describe, expect, it } from 'vitest'
import { MAX_UPLOAD_BYTES } from '../../lib/media/limits'
import { needsCompression, validateReadyForUpload } from './uploadFlow'

function file(size: number, type = 'video/mp4', name = 'clip.mp4'): File {
  return new File([new Uint8Array(size)], name, { type })
}

const meta = { durationSec: 30, width: 1280, height: 720 }

describe('uploadFlow compression gate', () => {
  it('requires conversion for MOV and duration for all uploads', () => {
    expect(needsCompression(file(1024, 'video/quicktime', 'clip.mov'))).toBe(
      true,
    )
    expect(validateReadyForUpload(file(1024), null)).toMatch(/duration/)
  })
  it('needs compression when file exceeds upload limit', () => {
    expect(needsCompression(file(MAX_UPLOAD_BYTES + 1))).toBe(true)
    expect(needsCompression(file(MAX_UPLOAD_BYTES))).toBe(false)
  })

  it('blocks upload when file is still too large', () => {
    expect(validateReadyForUpload(file(MAX_UPLOAD_BYTES + 1), meta)).toMatch(
      /Compress/i,
    )
    expect(validateReadyForUpload(file(1024), meta)).toBeNull()
  })
})
