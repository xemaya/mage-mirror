import type { Vec2 } from '../types'

export type ThrowDecision = { vel: Vec2 }

const WINDOW_T = 0.15     // 速度窗口时长(秒)
const THROW_SPEED = 0.9   // 峰值速度阈值(归一化/秒),与 v3 持平
const RELEASE_DROP = 0.7  // 当前速度 < 峰值×0.7 = 松手减速
const VEL_SCALE = 0.6     // 出射速度 = 峰值 × 此系数,与 v3 持平

type Sample = { vx: number; vy: number; speed: number; t: number }

/**
 * 单只手的速度环形窗口。抛出 = 窗口峰值 > 阈值 且(速度回落≥30% 或 手丢失)。
 * 出射方向取峰值附近 ≤3 帧平均(抗单帧噪声),大小取峰值。触发后清窗防重复。
 */
export class ThrowWindow {
  private buf: Sample[] = []
  private now = 0

  push(vel: Vec2, dt: number): ThrowDecision | null {
    this.now += dt
    this.buf.push({ vx: vel.x, vy: vel.y, speed: Math.hypot(vel.x, vel.y), t: this.now })
    this.trim()
    const peak = this.peak()
    if (!peak || peak.speed < THROW_SPEED) return null
    const cur = this.buf[this.buf.length - 1]
    return cur.speed < peak.speed * RELEASE_DROP ? this.fire(peak) : null
  }

  /** 手丢失时调用:窗口里已有过阈值峰值 → 视为挥太快跟丢,按峰值抛出 */
  lost(): ThrowDecision | null {
    this.trim()
    const peak = this.peak()
    const d = peak && peak.speed >= THROW_SPEED ? this.fire(peak) : null
    this.buf = []
    return d
  }

  private trim() {
    const cut = this.now - WINDOW_T
    while (this.buf.length && this.buf[0].t < cut) this.buf.shift()
  }

  private peak(): Sample | null {
    let p: Sample | null = null
    for (const s of this.buf) if (!p || s.speed > p.speed) p = s
    return p
  }

  private fire(peak: Sample): ThrowDecision {
    const i = this.buf.indexOf(peak)
    const near = this.buf.slice(Math.max(0, i - 1), i + 2)
    let x = 0, y = 0
    for (const s of near) { x += s.vx; y += s.vy }
    const len = Math.hypot(x, y) || 1
    this.buf = []
    return { vel: { x: (x / len) * peak.speed * VEL_SCALE, y: (y / len) * peak.speed * VEL_SCALE } }
  }
}
