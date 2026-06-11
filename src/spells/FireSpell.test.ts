import { describe, it, expect } from 'vitest'
import { FireSpell } from './FireSpell'
import type { GestureState } from '../types'

const g = (pose: GestureState['pose'], y = 0.5, vx = 0, vy = 0): GestureState => ({
  pose, palmCenter: { x: 0.5, y }, palmHeight: 1 - y, velocity: { x: vx, y: vy },
})

describe('FireSpell', () => {
  it('张掌 → flame，强度随掌高', () => {
    const s = new FireSpell()
    const lo = s.update(g('OPEN_PALM', 0.8), 0.016); expect(lo.phase).toBe('flame')
    const hi = s.update(g('OPEN_PALM', 0.2), 0.016); expect(hi.intensity).toBeGreaterThan(lo.intensity)
  })
  it('握拳 → held', () => {
    const s = new FireSpell()
    s.update(g('OPEN_PALM'), 0.016)
    expect(s.update(g('FIST'), 0.016).phase).toBe('held')
  })
  it('握拳后快速松开 → 掷出一颗抛射体', () => {
    const s = new FireSpell()
    s.update(g('FIST'), 0.016)
    const out = s.update(g('OPEN_PALM', 0.4, 0, -2.0), 0.016) // 快速上抛
    expect(out.projectiles.length).toBe(1)
    expect(out.projectiles[0].vel.y).toBeLessThan(0) // 向上飞(y减小)
  })
  it('握拳后慢速松开 → 不掷出', () => {
    const s = new FireSpell()
    s.update(g('FIST'), 0.016)
    const out = s.update(g('OPEN_PALM', 0.5, 0, -0.1), 0.016)
    expect(out.projectiles.length).toBe(0)
  })
  it('抛射体随时间飞行并最终落地移除', () => {
    const s = new FireSpell()
    s.update(g('FIST'), 0.016)
    s.update(g('OPEN_PALM', 0.4, 0, -2.0), 0.016)
    for (let i = 0; i < 600; i++) s.update(g('NONE'), 0.016) // 10s
    expect(s.update(g('NONE'), 0.016).projectiles.length).toBe(0)
  })
  it('无手 → idle', () => {
    const s = new FireSpell()
    expect(s.update(g('NONE'), 0.016).phase).toBe('idle')
  })
})
