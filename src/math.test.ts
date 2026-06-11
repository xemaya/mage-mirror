import { describe, it, expect } from 'vitest'
import { mulberry32, clamp, lerp, dist2 } from './math'

describe('math', () => {
  it('mulberry32 是确定性的：同种子同序列', () => {
    const a = mulberry32(42), b = mulberry32(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })
  it('mulberry32 输出落在 [0,1)', () => {
    const r = mulberry32(1)
    for (let i = 0; i < 100; i++) { const v = r(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1) }
  })
  it('clamp 夹取', () => { expect(clamp(5, 0, 1)).toBe(1); expect(clamp(-1, 0, 1)).toBe(0); expect(clamp(0.5,0,1)).toBe(0.5) })
  it('lerp 插值', () => { expect(lerp(0, 10, 0.5)).toBe(5) })
  it('dist2 欧氏距离', () => { expect(dist2({x:0,y:0},{x:3,y:4})).toBe(5) })
})
