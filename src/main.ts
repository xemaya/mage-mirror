import { startHandSource } from './tracking/HandSource'
import { classify } from './gestures/classify'
import { palmCenter, palmHeight, velocity } from './gestures/signals'
import { FireSpell } from './spells/FireSpell'
import { VfxScene } from './vfx/VfxScene'
import type { HandFrame, GestureState, SpellState, Vec2 } from './types'

const video = document.getElementById('cam') as HTMLVideoElement
const canvas = document.getElementById('gl') as HTMLCanvasElement
const hint = document.getElementById('hint')!

const params = new URLSearchParams(location.search)
const FREEZE = params.has('freeze')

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
  let lastT = performance.now() / 1000
  startHandSource({
    video,
    onFrame: (f: HandFrame) => {
      const now = f.t
      const dt = Math.min(0.05, Math.max(0.001, now - lastT))
      lastT = now
      const states = frameToStates(f, dt)
      vfx.render(states, now)
      hint.style.opacity = f.hands.length ? '0.3' : '0.7'
    },
  }).catch((e) => { hint.textContent = '需要摄像头权限才能施法：' + (e?.message ?? e) })
}
