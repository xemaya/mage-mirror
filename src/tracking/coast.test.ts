import { describe, it, expect } from 'vitest'
import { Coaster } from './coast'
import type { HandInput } from '../types'

const DT = 0.016
const hand = (x: number, y: number, vx = 0, vy = 0): HandInput =>
  ({ center: { x, y }, vel: { x: vx, y: vy }, present: true })
const none: HandInput = { center: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, present: false }

describe('Coaster', () => {
  it('从未见过手 → 不外推', () => {
    const c = new Coaster()
    expect(c.update(none, DT).present).toBe(false)
  })

  it('手在 → 原样透传, synthetic=false', () => {
    const c = new Coaster()
    const out = c.update(hand(0.3, 0.5, 1, 0), DT)
    expect(out.present).toBe(true)
    expect(out.synthetic).toBe(false)
    expect(out.center.x).toBeCloseTo(0.3, 5)
  })

  it('短暂丢失 → 沿最后速度外推虚拟手', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    const out = c.update(none, DT)
    expect(out.present).toBe(true)
    expect(out.synthetic).toBe(true)
    expect(out.center.x).toBeGreaterThan(0.3) // 朝速度方向移动了
  })

  it('丢失超 0.3s → 真丢失', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    let out = c.update(none, DT)
    for (let i = 0; i < 25; i++) out = c.update(none, DT) // 26×16ms ≈ 0.42s
    expect(out.present).toBe(false)
  })

  it('滑行中手回来 → 用真实手', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    c.update(none, DT)
    const out = c.update(hand(0.8, 0.2), DT)
    expect(out.synthetic).toBe(false)
    expect(out.center.x).toBeCloseTo(0.8, 5)
  })

  it('reset 后回到从未见过手', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    c.reset()
    expect(c.update(none, DT).present).toBe(false)
  })
})
