import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import type { HandFrame, Landmark } from '../types'

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm'
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

export type HandSourceOpts = { video: HTMLVideoElement; onFrame: (f: HandFrame) => void }

export async function startHandSource({ video, onFrame }: HandSourceOpts): Promise<() => void> {
  const vision = await FilesetResolver.forVisionTasks(WASM)
  const landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 2,
  })

  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
  video.srcObject = stream
  await video.play()

  let raf = 0
  let lastTime = -1
  const tick = () => {
    raf = requestAnimationFrame(tick)
    if (video.readyState < 2 || video.currentTime === lastTime) return
    lastTime = video.currentTime
    const res = landmarker.detectForVideo(video, performance.now())
    const hands: Landmark[][] = (res.landmarks ?? []).map((lms) =>
      lms.map((p) => ({ x: p.x, y: p.y, z: p.z })))
    onFrame({ hands, t: performance.now() / 1000 })
  }
  raf = requestAnimationFrame(tick)

  return () => {
    cancelAnimationFrame(raf)
    stream.getTracks().forEach((t) => t.stop())
    landmarker.close()
  }
}
