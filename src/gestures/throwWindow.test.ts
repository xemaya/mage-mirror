import { describe, it, expect } from 'vitest'
import { ThrowWindow } from './throwWindow'

const DT = 0.016
const v = (x: number, y = 0) => ({ x, y })

describe('ThrowWindow', () => {
  it('静止/慢速永不触发', () => {
    const w = new ThrowWindow()
    for (let i = 0; i < 100; i++) expect(w.push(v(0.5), DT)).toBeNull()
  })

  it('峰值过阈值+速度回落≥30% → 触发,方向取峰值附近平均,大小=峰值×0.6', () => {
    const w = new ThrowWindow()
    expect(w.push(v(0.5), DT)).toBeNull()
    expect(w.push(v(1.5), DT)).toBeNull()   // 峰值,但未回落
    expect(w.push(v(1.4), DT)).toBeNull()   // 回落 <30%
    const d = w.push(v(0.8), DT)            // 0.8 < 1.5*0.7 → 触发
    expect(d).not.toBeNull()
    expect(d!.vel.x).toBeCloseTo(1.5 * 0.6, 1)
    expect(d!.vel.y).toBeCloseTo(0, 5)
  })

  it('峰值过阈值后手丢失 → lost() 触发(挥太快跟丢场景)', () => {
    const w = new ThrowWindow()
    w.push(v(1.6), DT)
    const d = w.lost()
    expect(d).not.toBeNull()
    expect(Math.hypot(d!.vel.x, d!.vel.y)).toBeCloseTo(1.6 * 0.6, 1)
  })

  it('峰值已滑出 150ms 窗口 → lost() 不触发', () => {
    const w = new ThrowWindow()
    w.push(v(1.6), DT)
    for (let i = 0; i < 15; i++) w.push(v(0.1), DT) // 15×16ms=240ms,峰值过期
    expect(w.lost()).toBeNull()
  })

  it('触发后窗口清空,不重复触发', () => {
    const w = new ThrowWindow()
    w.push(v(1.5), DT)
    expect(w.push(v(0.5), DT)).not.toBeNull()
    expect(w.push(v(0.5), DT)).toBeNull()
    expect(w.lost()).toBeNull()
  })

  it('方向含 y 分量(斜抛)', () => {
    const w = new ThrowWindow()
    w.push({ x: 1.2, y: -0.9 }, DT)
    const d = w.lost()
    expect(d!.vel.x).toBeGreaterThan(0)
    expect(d!.vel.y).toBeLessThan(0)
  })
})
