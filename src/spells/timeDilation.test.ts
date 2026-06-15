import { describe, it, expect } from 'vitest'
import { timeScale } from './timeDilation'

describe('timeScale', () => {
  it('未抛出(Infinity)或负数 → 1', () => {
    expect(timeScale(Infinity)).toBe(1)
    expect(timeScale(-1)).toBe(1)
  })
  it('抛出后 0.15s 内压到 0.3', () => {
    expect(timeScale(0)).toBeCloseTo(0.3, 5)
    expect(timeScale(0.14)).toBeCloseTo(0.3, 5)
  })
  it('0.15~0.4s 线性缓回 1', () => {
    expect(timeScale(0.15)).toBeCloseTo(0.3, 5)
    expect(timeScale(0.275)).toBeCloseTo(0.65, 5)
    expect(timeScale(0.4)).toBeCloseTo(1, 5)
  })
  it('之后恒为 1', () => {
    expect(timeScale(5)).toBe(1)
  })
})
