import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import type { HandFrame, Landmark } from '../types'

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm'
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

export type HandSourceOpts = {
  video: HTMLVideoElement
  onFrame: (f: HandFrame) => void
  /** 进度回报：'唤起摄像头' → '加载模型' → '' (就绪) */
  onStatus?: (s: string) => void
}

export async function startHandSource({ video, onFrame, onStatus }: HandSourceOpts): Promise<() => void> {
  // 安全上下文检查：非 localhost/https 时 mediaDevices 不存在，给出可诊断的错误
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('INSECURE_CONTEXT')
  }

  // 1) 先要摄像头 —— 这样权限弹窗紧跟用户点击出现，且不被模型下载拖到 6 秒后
  onStatus?.('正在唤起摄像头…')
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  })
  video.srcObject = stream
  await video.play()

  // 2) 再加载 MediaPipe 模型
  onStatus?.('正在加载魔法模型…')
  const vision = await FilesetResolver.forVisionTasks(WASM)
  const landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 2,
    minTrackingConfidence: 0.3, // 默认0.5;调低换召回,快速挥手少丢
  })
  onStatus?.('')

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
