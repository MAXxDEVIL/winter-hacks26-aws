export type VideoMeta = {
  durationSec: number
  width: number
  height: number
}

export async function readVideoMeta(file: File): Promise<VideoMeta> {
  if (typeof document === 'undefined') {
    throw new Error('Video metadata is unavailable in this environment.')
  }

  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.preload = 'metadata'
  video.muted = true
  video.src = url

  try {
    const meta = await new Promise<VideoMeta>((resolve, reject) => {
      const cleanup = () => {
        video.removeEventListener('loadedmetadata', onLoaded)
        video.removeEventListener('error', onError)
      }
      const onLoaded = () => {
        cleanup()
        resolve({
          durationSec: Number.isFinite(video.duration) ? video.duration : 0,
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
        })
      }
      const onError = () => {
        cleanup()
        reject(
          new Error('Could not read video metadata. Try a different file.'),
        )
      }
      video.addEventListener('loadedmetadata', onLoaded)
      video.addEventListener('error', onError)
    })
    return meta
  } finally {
    URL.revokeObjectURL(url)
    video.removeAttribute('src')
    video.load()
  }
}
