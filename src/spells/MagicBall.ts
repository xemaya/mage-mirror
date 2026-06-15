// src/spells/MagicBall.ts
import type { HandInput, BallState, BallEvent, Vec2 } from '../types'

const GRAVITY = 0.25 // 轻重力,接近水平对抛
const CATCH_R = 0.22 // 飞行球离手多近算接住
const GRACE = 0.18   // 抛出后多久才可被接(防抛出手瞬间自接)
const FLOOR_Y = 1.15
const X_MIN = -0.15
const X_MAX = 1.15
const MAX_FLIGHT = 4
const CHARGE_T = 2   // 持球到满蓄力的秒数

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * 全场唯一一颗魔法球。v4:抛出判定不再内置速度阈值,改为消费上游
 * throwWindow 写入 HandInput.throwVel 的结果;输出当帧事件与蓄力 charge。
 * 持球手真丢失(coast 已超时)且无抛出 → 球熄灭等手回来。
 * 纯逻辑,零渲染依赖。hands 按固定 slot 0/1 传入。
 */
export class MagicBall {
  private active = false
  private flying = false
  private held = -1
  private pos: Vec2 = { x: 0.5, y: 0.5 }
  private vel: Vec2 = { x: 0, y: 0 }
  private since = 0
  private charge = 0

  update(hands: HandInput[], dt: number): BallState {
    const events: BallEvent[] = []

    if (!this.active) {
      const i = hands.findIndex((h) => h.present)
      if (i < 0) return this.state(events)
      this.active = true; this.flying = false; this.held = i
      this.pos = { ...hands[i].center }; this.vel = { x: 0, y: 0 }; this.charge = 0
      events.push('ignite')
    }

    if (!this.flying) {
      let h = hands[this.held]
      const tv = h?.throwVel
      if (tv) {
        // 抛出(包括挥太快跟丢:present=false 但窗口给了 throwVel)
        if (h.present) this.pos = { ...h.center }
        this.flying = true; this.held = -1; this.since = 0
        this.vel = { ...tv }; this.charge = 0
        events.push('throw')
      } else {
        if (!h || !h.present) {
          // 换手帧不消费新手的 throwVel(下一帧窗口结果照常生效)——同帧"旧手消失+新手抛出"的极端对齐会被静默忽略,属可接受边角
          const j = hands.findIndex((x) => x.present)
          if (j >= 0) { this.held = j; h = hands[j] }
          else {
            // coast 已超时、窗口也没给抛出 → 熄灭,等手回来重新点燃
            this.active = false; this.held = -1; this.charge = 0
            return this.state(events)
          }
        }
        this.charge = Math.min(1, this.charge + dt / CHARGE_T)
        this.pos = { ...h.center }
      }
    }

    if (this.flying) {
      this.since += dt
      this.vel.y += GRAVITY * dt
      this.pos.x += this.vel.x * dt
      this.pos.y += this.vel.y * dt
      if (this.since > GRACE) {
        for (let i = 0; i < hands.length; i++) {
          const h = hands[i]
          if (h.present && dist(this.pos, h.center) < CATCH_R) {
            this.flying = false; this.held = i; this.pos = { ...h.center }
            this.vel = { x: 0, y: 0 }; this.charge = 0
            events.push('catch')
            break
          }
        }
      }
      if (this.flying && (this.pos.y > FLOOR_Y || this.pos.x < X_MIN || this.pos.x > X_MAX || this.since > MAX_FLIGHT)) {
        const j = hands.findIndex((h) => h.present)
        if (j >= 0) { this.flying = false; this.held = j; this.pos = { ...hands[j].center }; this.vel = { x: 0, y: 0 }; this.charge = 0 }
        else { this.active = false }
      }
    }

    return this.state(events)
  }

  private state(events: BallEvent[]): BallState {
    return { active: this.active, pos: { ...this.pos }, flying: this.flying, charge: this.charge, events }
  }
}
