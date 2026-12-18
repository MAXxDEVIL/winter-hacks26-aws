export const MAX_RECORDING_SECONDS = 4 * 60
export const TARGET_RECORDING_VIDEO_BITS = 1_500_000
export const TARGET_RECORDING_AUDIO_BITS = 96_000
export const TARGET_RECORDING_FPS = 24
export const TARGET_RECORDING_HEIGHT = 720

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]

export function pickRecordingMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const mime of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime
  }
  return ''
}

export function recordingFileExtension(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'mp4'
  if (mimeType.includes('webm')) return 'webm'
  return 'mp4'
}

export function canRecordVideo(): { ok: boolean; reason?: string } {
  if (typeof window === 'undefined')
    return { ok: false, reason: 'Recording is unavailable.' }
  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      reason: 'Camera recording is not supported in this browser.',
    }
  }
  if (typeof MediaRecorder === 'undefined') {
    return {
      ok: false,
      reason: 'MediaRecorder is not supported in this browser.',
    }
  }
  return { ok: true }
}

export async function startCameraStream(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
    },
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: TARGET_RECORDING_HEIGHT },
      frameRate: { ideal: TARGET_RECORDING_FPS },
    },
  })
}

export function stopStream(stream: MediaStream | null) {
  for (const track of stream?.getTracks() ?? []) track.stop()
}
