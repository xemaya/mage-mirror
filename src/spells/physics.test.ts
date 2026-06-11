import { describe, it, expect } from 'vitest'
import { stepProjectile, GRAVITY } from './physics'

describe('physics', () => {
  it('无重力时匀速直线', () => {
    let p = { pos: { x: 0, y: 0.5 }, vel: { x: 1, y: 0 }, born: 0 }
    p = stepProjectile(p, 0.1, 0)
    expect(p.pos.x).toBeCloseTo(0.1, 5); expect(p.pos.y).toBeCloseTo(0.5, 5)
  })
  it('重力使 y 速度增加、位置下落(y增大)', () => {
    let p = { pos: { x: 0, y: 0.2 }, vel: { x: 0, y: 0 }, born: 0 }
    p = stepProjectile(p, 0.1, GRAVITY)
    expect(p.vel.y).toBeCloseTo(GRAVITY * 0.1, 5)
    expect(p.pos.y).toBeGreaterThan(0.2)
  })
  it('确定性：相同输入相同输出', () => {
    const a = stepProjectile({ pos:{x:0,y:0}, vel:{x:1,y:1}, born:0 }, 0.016, GRAVITY)
    const b = stepProjectile({ pos:{x:0,y:0}, vel:{x:1,y:1}, born:0 }, 0.016, GRAVITY)
    expect(a).toEqual(b)
  })
})
