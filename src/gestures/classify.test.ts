import { describe, it, expect } from 'vitest'
import { classify } from './classify'
import { OPEN_PALM, FIST, POINT, PINCH } from '../../fixtures/poses'

describe('classify', () => {
  it('张开手掌 → OPEN_PALM', () => { expect(classify(OPEN_PALM)).toBe('OPEN_PALM') })
  it('握拳 → FIST', () => { expect(classify(FIST)).toBe('FIST') })
  it('食指指向 → POINT', () => { expect(classify(POINT)).toBe('POINT') })
  it('捏合 → PINCH', () => { expect(classify(PINCH)).toBe('PINCH') })
  it('空/残缺 → NONE', () => { expect(classify([])).toBe('NONE') })
})
