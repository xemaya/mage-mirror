import { startHandSource } from './tracking/HandSource'
import { palmCenter, velocity } from './gestures/signals'
import { ThrowSpell } from './spells/ThrowSpell'
import { VfxScene } from './vfx/VfxScene'
import type { HandFrame, SpellState, Vec2 } from './types'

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

// 每手一套状态机（slot 0/1）+ 上一帧掌心
const spells = [new ThrowSpell(), new ThrowSpell()]
const prevCenters: (Vec2 | null)[] = [null, null]
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)

/** 把本帧检测到的手按「与上一帧最近」分配到固定 slot，避免左右手错位导致速度乱跳→误抛 */
function matchSlots(centers: Vec2[]): number[] {
  if (centers.length === 0) return []
  const p0 = prevCenters[0], p1 = prevCenters[1]
  if (centers.length === 1) {
    const d0 = p0 ? dist(centers[0], p0) : Infinity
    const d1 = p1 ? dist(centers[0], p1) : Infinity
    return [d1 < d0 ? 1 : 0]
  }
  if (!p0 && !p1) return [0, 1]
  const cost = (h: number, s: number) => {
    const p = s === 0 ? p0 : p1
    return p ? dist(centers[h], p) : 0.5
  }
  return cost(0, 1) + cost(1, 0) < cost(0, 0) + cost(1, 1) ? [1, 0] : [0, 1]
}

function frameToStates(f: HandFrame, dt: number): SpellState[] {
  const centers = f.hands.slice(0, 2).map(palmCenter)
  const slots = matchSlots(centers)
  const states: (SpellState | null)[] = [null, null]
  const used = new Set<number>()
  for (let i = 0; i < centers.length; i++) {
    const slot = slots[i]
    const center = centers[i]
    const vel = velocity(center, prevCenters[slot], dt)
    states[slot] = spells[slot].update(center, vel, true, dt)
    prevCenters[slot] = center
    used.add(slot)
  }
  for (let s = 0; s < 2; s++) {
    if (used.has(s)) continue
    prevCenters[s] = null
    states[s] = spells[s].update({ x: 0, y: 0 }, { x: 0, y: 0 }, false, dt)
  }
  return states as SpellState[]
}

if (FREEZE) {
  // harness 模式：不开摄像头，手动喂帧 + 确定性时间
  overlay.style.display = 'none'
  let simTime = 0
  ;(window as any).__mage = {
    feed(frame: HandFrame, dt = 0.016) {
      simTime += dt
      const states = frameToStates(frame, dt)
      vfx.render(states, simTime, dt)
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
          if (!entered) { entered = true; overlay.style.display = 'none'; vfx.setVideo(video) }
          const now = f.t
          const dt = Math.min(0.05, Math.max(0.001, now - lastT))
          lastT = now
          const states = frameToStates(f, dt)
          vfx.render(states, now, dt)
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
