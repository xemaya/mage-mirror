import type { Vec2 } from '../types'

export type OneEuroOpts = { minCutoff?: number; beta?: number; dCutoff?: number }

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff)
  return 1 / (1 + tau / dt)
}

/**
 * One-Euro 滤波器(标准实现):静止时强平滑(minCutoff 低通),
 * 移动越快截止频率越高(beta 项)→ 平滑自动减弱、不拖影。
 */
export class OneEuro {
  private minCutoff: number
  private beta: number
  private dCutoff: number
  private xPrev: number | null = null
  private dxPrev = 0

  constructor({ minCutoff = 1.0, beta = 1.1, dCutoff = 1.0 }: OneEuroOpts = {}) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff
  }

  filter(x: number, dt: number): number {
    if (this.xPrev === null || dt <= 0) { this.xPrev = x; return x }
    const dx = (x - this.xPrev) / dt
    this.dxPrev += alpha(this.dCutoff, dt) * (dx - this.dxPrev)
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dxPrev)
    this.xPrev += alpha(cutoff, dt) * (x - this.xPrev)
    return this.xPrev
  }

  reset() { this.xPrev = null; this.dxPrev = 0 }
}

/** 掌心坐标用:x/y 各一套 OneEuro */
export class OneEuro2 {
  private fx: OneEuro
  private fy: OneEuro
  constructor(opts: OneEuroOpts = {}) { this.fx = new OneEuro(opts); this.fy = new OneEuro(opts) }
  filter(v: Vec2, dt: number): Vec2 { return { x: this.fx.filter(v.x, dt), y: this.fy.filter(v.y, dt) } }
  reset() { this.fx.reset(); this.fy.reset() }
}
