import { env } from '../env'

export const MAX_DURATION_SECONDS = 4 * 60
export const MAX_UPLOAD_BYTES =
  Math.min(env.VITE_MAX_UPLOAD_MB, 200) * 1024 * 1024
export const MAX_INPUT_BYTES = 500 * 1024 * 1024
export const TARGET_VIDEO_BITRATE = 1_500_000
export const TARGET_AUDIO_BITRATE = 96_000
export const TARGET_FPS = 24
export const TARGET_HEIGHT = 720

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
