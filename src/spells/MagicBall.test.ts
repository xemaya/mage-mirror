import { describe, it, expect } from 'vitest'
import { MagicBall } from './MagicBall'
import type { HandInput, Vec2 } from '../types'

const C = (x: number, y: number): Vec2 => ({ x, y })
const hand = (x: number, y: number, vx = 0, vy = 0): HandInput => ({ center: C(x, y), vel: C(vx, vy), present: true })
const none: HandInput = { center: C(0, 0), vel: C(0, 0), present: false }

describe('MagicBall', () => {
  it('没有手 → 未激活', () => {
    const b = new MagicBall()
    expect(b.update([none, none], 0.016).active).toBe(false)
  })

  it('出现一只手 → 球被握在那只手(不飞行)', () => {
    const b = new MagicBall()
    const s = b.update([hand(0.3, 0.5), none], 0.016)
    expect(s.active).toBe(true)
    expect(s.flying).toBe(false)
    expect(s.pos.x).toBeCloseTo(0.3, 5)
  })

  it('持球手快速挥 → 球飞出(灵敏:速度~1 即可)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], 0.016) // 握住
    const s = b.update([hand(0.3, 0.5, 1.0, 0), none], 0.016) // 速度 1.0 挥手
    expect(s.flying).toBe(true)
  })

  it('慢速移动不抛(速度 0.4)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], 0.016)
    const s = b.update([hand(0.32, 0.5, 0.4, 0), none], 0.016)
    expect(s.flying).toBe(false)
  })

  it('左手抛 → 右手接住(飞行球靠近另一只手)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], 0.016)                 // 左(slot0)握住
    b.update([hand(0.3, 0.5, 1.5, 0), none], 0.016)         // 左手快速右挥 → 抛出(vel≈0.9 →右飞)
    // 飞过宽限期(右手暂不在)
    for (let i = 0; i < 14; i++) b.update([none, none], 0.016)
    const sFly = b.update([none, none], 0.016)
    expect(sFly.flying).toBe(true)
    // 右手(slot1)出现在飞行球位置 → 接住
    const caught = b.update([none, hand(sFly.pos.x, sFly.pos.y)], 0.016)
    expect(caught.flying).toBe(false)
    expect(caught.pos.x).toBeCloseTo(sFly.pos.x, 1)
  })

  it('飞出界且无手 → 回到未激活(等手回来再生)', () => {
    const b = new MagicBall()
    b.update([hand(0.5, 0.5), none], 0.016)
    b.update([hand(0.5, 0.5, 4, 0), none], 0.016) // 猛抛
    for (let i = 0; i < 200; i++) b.update([none, none], 0.016)
    expect(b.update([none, none], 0.016).active).toBe(false)
  })

  it('确定性：相同输入相同输出', () => {
    const run = () => {
      const b = new MagicBall()
      b.update([hand(0.3, 0.5), none], 0.016)
      return b.update([hand(0.3, 0.5, 1.5, -0.5), none], 0.016)
    }
    expect(run()).toEqual(run())
  })
})
