import { describe, it, expect } from 'vitest'
import { OneEuro, OneEuro2 } from './oneEuro'
import { mulberry32 } from '../math'

const DT = 1 / 60

describe('OneEuro', () => {
  it('首帧直通', () => {
    const f = new OneEuro()
    expect(f.filter(0.5, DT)).toBe(0.5)
  })

  it('静止+噪声 → 输出抖动远小于输入抖动', () => {
    const f = new OneEuro()
    const rnd = mulberry32(42)
    let rawDev = 0, outDev = 0, n = 0
    let out = 0
    for (let i = 0; i < 120; i++) {
      const raw = 0.5 + (rnd() - 0.5) * 0.04 // ±0.02 噪声
      out = f.filter(raw, DT)
      if (i >= 60) { rawDev += Math.abs(raw - 0.5); outDev += Math.abs(out - 0.5); n++ }
    }
    expect(outDev / n).toBeLessThan((rawDev / n) * 0.5)
  })

  it('快速移动 → 紧跟原始值(滞后小)', () => {
    const f = new OneEuro()
    f.filter(0, DT)
    let out = 0, raw = 0
    for (let i = 1; i <= 30; i++) {
      raw = i / 30 // 1秒移动跨半屏以上(速度 2/s)
      out = f.filter(raw, DT)
    }
    expect(Math.abs(out - raw)).toBeLessThan(0.05)
  })

  it('reset 后重新首帧直通', () => {
    const f = new OneEuro()
    f.filter(0.1, DT); f.filter(0.2, DT)
    f.reset()
    expect(f.filter(0.9, DT)).toBe(0.9)
  })

  it('OneEuro2 对 x/y 各自滤波', () => {
    const f = new OneEuro2()
    const v = f.filter({ x: 0.3, y: 0.7 }, DT)
    expect(v).toEqual({ x: 0.3, y: 0.7 })
  })
})
