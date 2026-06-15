import { describe, it, expect } from 'vitest'
import { shake } from './shake'

describe('shake', () => {
  it('未抛出(Infinity)/越界 → 零偏移', () => {
    expect(shake(Infinity)).toEqual({ dx: 0, dy: 0 })
    expect(shake(-0.1)).toEqual({ dx: 0, dy: 0 })
    expect(shake(0.4)).toEqual({ dx: 0, dy: 0 })
  })
  it('期内有非零偏移且幅度有界', () => {
    let maxAmp = 0, any = false
    for (let t = 0; t < 0.4; t += 0.01) {
      const { dx, dy } = shake(t)
      const a = Math.hypot(dx, dy)
      maxAmp = Math.max(maxAmp, a)
      if (a > 0.001) any = true
    }
    expect(any).toBe(true)
    expect(maxAmp).toBeLessThan(0.06)
  })
  it('衰减:后段幅度小于前段峰值', () => {
    const early = Math.hypot(shake(0.05).dx, shake(0.05).dy)
    const late = Math.hypot(shake(0.35).dx, shake(0.35).dy)
    expect(late).toBeLessThan(Math.max(early, 0.01))
  })
  it('确定性', () => {
    expect(shake(0.123)).toEqual(shake(0.123))
  })
})
