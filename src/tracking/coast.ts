import type { HandInput, Vec2 } from '../types'

const COAST_T = 0.3 // 丢失后外推时长(秒)
const DAMP = 6      // 外推速度指数衰减率(/秒)

export type CoastedHand = HandInput & { synthetic: boolean }

/**
 * 手丢失后 ≤COAST_T 秒用最后速度衰减外推「虚拟手」,掩盖 MediaPipe 瞬时丢帧,
 * 球不再因为追踪抖一下就脱手。抛出后须 reset(),防虚拟手把刚抛的球又接回去。
 */
export class Coaster {
  private center: Vec2 = { x: 0, y: 0 }
  private vel: Vec2 = { x: 0, y: 0 }
  private lostFor = -1 // <0 = 从未见过手/已 reset

  update(real: HandInput, dt: number): CoastedHand {
    if (real.present) {
      this.center = { ...real.center }
      this.vel = { ...real.vel }
      this.lostFor = 0
      return { ...real, synthetic: false }
    }
    if (this.lostFor < 0) return { ...real, synthetic: false }
    this.lostFor += dt
    if (this.lostFor > COAST_T) return { ...real, synthetic: false }
    const k = Math.exp(-DAMP * dt)
    this.vel = { x: this.vel.x * k, y: this.vel.y * k }
    this.center = { x: this.center.x + this.vel.x * dt, y: this.center.y + this.vel.y * dt }
    return { center: { ...this.center }, vel: { ...this.vel }, present: true, synthetic: true }
  }

  reset() { this.lostFor = -1; this.vel = { x: 0, y: 0 } }
}
