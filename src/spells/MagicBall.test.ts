// src/spells/MagicBall.test.ts
import { describe, it, expect } from 'vitest'
import { MagicBall } from './MagicBall'
import type { HandInput, Vec2 } from '../types'

const DT = 0.016
const C = (x: number, y: number): Vec2 => ({ x, y })
const hand = (x: number, y: number, throwVel: Vec2 | null = null): HandInput =>
  ({ center: C(x, y), vel: C(0, 0), present: true, throwVel })
const none: HandInput = { center: C(0, 0), vel: C(0, 0), present: false }

describe('MagicBall v4', () => {
  it('没有手 → 未激活、无事件', () => {
    const b = new MagicBall()
    const s = b.update([none, none], DT)
    expect(s.active).toBe(false)
    expect(s.events).toEqual([])
  })

  it('出现一只手 → ignite 一次,球被握住,不重复', () => {
    const b = new MagicBall()
    const s = b.update([hand(0.3, 0.5), none], DT)
    expect(s.events).toEqual(['ignite'])
    expect(s.flying).toBe(false)
    expect(s.pos.x).toBeCloseTo(0.3, 5)
    expect(b.update([hand(0.3, 0.5), none], DT).events).toEqual([])
  })

  it('charge 随持球累积,约 2s 到 1', () => {
    const b = new MagicBall()
    let s = b.update([hand(0.3, 0.5), none], DT)
    for (let i = 0; i < 60; i++) s = b.update([hand(0.3, 0.5), none], DT)
    expect(s.charge).toBeGreaterThan(0.4)
    expect(s.charge).toBeLessThan(0.6)
    for (let i = 0; i < 80; i++) s = b.update([hand(0.3, 0.5), none], DT)
    expect(s.charge).toBe(1)
  })

  it('throwVel 注入 → 抛出 + throw 事件 + charge 清零', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const s = b.update([hand(0.3, 0.5, C(0.9, -0.2)), none], DT)
    expect(s.flying).toBe(true)
    expect(s.events).toEqual(['throw'])
    expect(s.charge).toBe(0)
  })

  it('无 throwVel 永不抛出(慢/快由窗口层决定,这里不再有内置阈值)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const fast: HandInput = { center: C(0.4, 0.5), vel: C(5, 0), present: true }
    expect(b.update([fast, none], DT).flying).toBe(false)
  })

  it('挥太快跟丢:present=false 但带 throwVel → 照样抛出(防御路径)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const s = b.update([{ center: C(0.3, 0.5), vel: C(0, 0), present: false, throwVel: C(0.9, 0) }, none], DT)
    expect(s.flying).toBe(true)
    expect(s.events).toContain('throw')
  })

  it('左手抛 → 右手接 + catch 事件', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    b.update([hand(0.3, 0.5, C(0.9, 0)), none], DT)
    for (let i = 0; i < 14; i++) b.update([none, none], DT) // 飞过宽限期
    const sFly = b.update([none, none], DT)
    expect(sFly.flying).toBe(true)
    const caught = b.update([none, hand(sFly.pos.x, sFly.pos.y)], DT)
    expect(caught.flying).toBe(false)
    expect(caught.events).toEqual(['catch'])
    expect(caught.charge).toBe(0)
  })

  it('持球手真丢失(无抛出) → 球熄灭,手回来重新 ignite', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const s = b.update([none, none], DT) // coast 超时后上游会传 present=false
    expect(s.active).toBe(false)
    expect(b.update([hand(0.6, 0.5), none], DT).events).toEqual(['ignite'])
  })

  it('飞出界且无手 → 回到未激活', () => {
    const b = new MagicBall()
    b.update([hand(0.5, 0.5), none], DT)
    b.update([hand(0.5, 0.5, C(2.4, 0)), none], DT)
    for (let i = 0; i < 200; i++) b.update([none, none], DT)
    expect(b.update([none, none], DT).active).toBe(false)
  })

  it('持球手丢失但另一手在 → 换手持球,不熄灭不发事件,pos 跟新手', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT) // ignite slot0
    const s = b.update([none, hand(0.7, 0.5)], DT)
    expect(s.active).toBe(true)
    expect(s.flying).toBe(false)
    expect(s.events).toEqual([]) // 换手不发事件
    expect(s.pos.x).toBeCloseTo(0.7, 5) // pos 跟新手
  })

  it('确定性：相同输入相同输出', () => {
    const run = () => {
      const b = new MagicBall()
      b.update([hand(0.3, 0.5), none], DT)
      return b.update([hand(0.3, 0.5, C(0.9, -0.3)), none], DT)
    }
    expect(run()).toEqual(run())
  })
})
