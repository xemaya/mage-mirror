import { startHandSource } from './tracking/HandSource'
import { classify } from './gestures/classify'
import { palmCenter, palmHeight, velocity } from './gestures/signals'
import { FireSpell } from './spells/FireSpell'
import { VfxScene } from './vfx/VfxScene'
import type { HandFrame, GestureState, SpellState, Vec2 } from './types'

const video = document.getElementById('cam') as HTMLVideoElement
const canvas = document.getElementById('gl') as HTMLCanvasElement
const hint = document.getElementById('hint')!
const overlay = document.getElementById('overlay') as HTMLDivElement
const startBtn = document.getElementById('start') as HTMLButtonElement
const status = document.getElementById('status') as HTMLDivElement

const params = new URLSearchParams(location.search)
const FREEZE = params.has('freeze')

/** 把摄像头错误翻译成用户能照做的中文指引 */
function describeCamError(e: any): string {
  if (e?.message === 'INSECURE_CONTEXT')
    return '请用 http://localhost:5180 打开（IP/局域网地址浏览器不给摄像头）'
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '摄像头被拒绝：点地址栏左侧 🔒 → 网站设置 → 摄像头 → 允许；macOS 还需在「系统设置 › 隐私与安全 › 摄像头」勾选你的浏览器，然后刷新重试'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '没检测到摄像头设备'
    case 'NotReadableError':
      return '摄像头被其他程序占用，关掉它（如视频会议）再刷新'
    default:
      return '摄像头启动失败：' + (e?.message ?? e)
  }
}

const vfx = new VfxScene(canvas, { preserveDrawingBuffer: FREEZE })
window.addEventListener('resize', () => vfx.resize())

// 每只手一套状态机 + 上一帧掌心
const spells = [new FireSpell(), new FireSpell()]
const prevCenters: (Vec2 | null)[] = [null, null]

function frameToStates(f: HandFrame, dt: number): SpellState[] {
  const states: SpellState[] = []
  for (let i = 0; i < Math.min(f.hands.length, 2); i++) {
    const lm = f.hands[i]
    const center = palmCenter(lm)
    const g: GestureState = {
      pose: classify(lm),
      palmCenter: center,
      palmHeight: palmHeight(center),
      velocity: velocity(center, prevCenters[i], dt),
    }
    prevCenters[i] = center
    states.push(spells[i].update(g, dt))
  }
  // 没出现的手 → 喂 NONE 让其衰减
  for (let i = f.hands.length; i < 2; i++) {
    prevCenters[i] = null
    states.push(spells[i].update({ pose: 'NONE', palmCenter: { x: 0, y: 0 }, palmHeight: 0, velocity: { x: 0, y: 0 } }, dt))
  }
  return states
}

if (FREEZE) {
  // harness 模式：不开摄像头，手动喂帧 + 确定性时间
  overlay.style.display = 'none'
  let simTime = 0
  ;(window as any).__mage = {
    feed(frame: HandFrame, dt = 0.016) {
      simTime += dt
      const states = frameToStates(frame, dt)
      vfx.render(states, simTime)
      return states
    },
  }
  document.getElementById('cam')!.remove()
  hint.textContent = 'FREEZE / harness 模式'
} else {
  // 摄像头必须由用户手势触发：点击后权限弹窗才稳定出现
  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true
    status.classList.remove('err')
    let lastT = performance.now() / 1000
    let entered = false
    try {
      await startHandSource({
        video,
        onStatus: (s) => { status.textContent = s },
        onFrame: (f: HandFrame) => {
          if (!entered) { entered = true; overlay.style.display = 'none' }
          const now = f.t
          const dt = Math.min(0.05, Math.max(0.001, now - lastT))
          lastT = now
          const states = frameToStates(f, dt)
          vfx.render(states, now)
          hint.style.opacity = f.hands.length ? '0.3' : '0.7'
        },
      })
    } catch (e) {
      startBtn.disabled = false
      status.classList.add('err')
      status.textContent = describeCamError(e)
    }
  })
}
