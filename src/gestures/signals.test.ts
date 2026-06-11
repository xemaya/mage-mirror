import { describe, it, expect } from 'vitest'
import { palmCenter, palmHeight, velocity } from './signals'
import { OPEN_PALM } from '../../fixtures/poses'

describe('signals', () => {
  it('palmCenter 在腕与中指MCP之间', () => {
    const c = palmCenter(OPEN_PALM)
    expect(c.x).toBeGreaterThan(0.4); expect(c.x).toBeLessThan(0.6)
    expect(c.y).toBeGreaterThan(0.55); expect(c.y).toBeLessThan(0.8)
  })
  it('palmHeight = 1 - y，手举高(y小)则值大', () => {
    const high = palmHeight({ x: 0.5, y: 0.2 }), low = palmHeight({ x: 0.5, y: 0.8 })
    expect(high).toBeGreaterThan(low)
    expect(high).toBeCloseTo(0.8, 5)
  })
  it('velocity = 位移/dt', () => {
    const v = velocity({ x: 0.5, y: 0.5 }, { x: 0.4, y: 0.5 }, 0.1)
    expect(v.x).toBeCloseTo(1.0, 5); expect(v.y).toBeCloseTo(0, 5)
  })
  it('无 prev 或 dt<=0 → 速度 0', () => {
    expect(velocity({ x: 0.5, y: 0.5 }, null, 0.1)).toEqual({ x: 0, y: 0 })
    expect(velocity({ x: 0.5, y: 0.5 }, { x: 0.1, y: 0.1 }, 0)).toEqual({ x: 0, y: 0 })
  })
})
