import { describe, it, expect } from 'vitest'
import { ThrowSpell } from './ThrowSpell'
import type { Vec2 } from '../types'

const C = (x = 0.5, y = 0.5): Vec2 => ({ x, y })
const V = (x = 0, y = 0): Vec2 => ({ x, y })

describe('ThrowSpell', () => {
  it('手在画面里且慢速 → 握着火球(armed)，不抛出', () => {
    const s = new ThrowSpell()
    const out = s.update(C(), V(0.1, 0), true, 0.016)
    expect(out.armed).toBe(true)
    expect(out.projectiles.length).toBe(0)
    expect(out.anchor).toEqual(C())
  })

  it('快速挥手(超过阈值) → 抛出一颗火球，朝挥手方向飞', () => {
    const s = new ThrowSpell()
    const out = s.update(C(0.5, 0.5), V(3.0, -1.0), true, 0.016) // 快速右上挥
    expect(out.projectiles.length).toBe(1)
    expect(out.projectiles[0].vel.x).toBeGreaterThan(0)
    expect(out.projectiles[0].vel.y).toBeLessThan(0)
    expect(out.armed).toBe(false) // 刚抛出，进入冷却
  })

  it('抛出后短暂冷却：手仍在也不立刻 armed，冷却结束后恢复', () => {
    const s = new ThrowSpell()
    s.update(C(), V(3.0, 0), true, 0.016) // 抛出
    const during = s.update(C(), V(0, 0), true, 0.1)
    expect(during.armed).toBe(false) // 冷却中
    for (let i = 0; i < 40; i++) s.update(C(), V(0, 0), true, 0.016) // 等冷却过
    const after = s.update(C(), V(0, 0), true, 0.016)
    expect(after.armed).toBe(true) // 火球回来了
  })

  it('手离开画面 → 不 armed、不新抛，已抛出的继续飞', () => {
    const s = new ThrowSpell()
    s.update(C(), V(3.0, 0), true, 0.016) // 抛一颗
    const gone = s.update(C(), V(0, 0), false, 0.016)
    expect(gone.armed).toBe(false)
    expect(gone.projectiles.length).toBe(1) // 飞行中那颗还在
  })

  it('抛出的火球最终飞出界/超时被移除', () => {
    const s = new ThrowSpell()
    s.update(C(0.5, 0.5), V(4.0, 0), true, 0.016)
    for (let i = 0; i < 600; i++) s.update(C(), V(0, 0), false, 0.016) // 10s
    expect(s.update(C(), V(0, 0), false, 0.016).projectiles.length).toBe(0)
  })

  it('确定性：相同输入序列产生相同抛射体', () => {
    const run = () => {
      const s = new ThrowSpell()
      s.update(C(0.5, 0.5), V(3.0, -1.0), true, 0.016)
      return s.update(C(0.5, 0.5), V(0, 0), true, 0.016).projectiles[0]
    }
    expect(run()).toEqual(run())
  })
})
