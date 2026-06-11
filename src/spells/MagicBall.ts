import type { HandInput, BallState, Vec2 } from '../types'

const THROW_SPEED = 0.9   // 挥手抛出阈值(归一化/秒)——调低=更灵敏
const VEL_SCALE = 0.6     // 抛射初速 = 手速 × 此系数
const GRAVITY = 0.25      // 轻重力,接近水平对抛
const CATCH_R = 0.22      // 飞行球离手多近算接住
const GRACE = 0.18        // 抛出后多久才可被接(防抛出手瞬间自接)
const FLOOR_Y = 1.15
const X_MIN = -0.15
const X_MAX = 1.15
const MAX_FLIGHT = 4

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * 全场唯一一颗魔法球：被某只手握着，挥手抛飞，飞行中靠近另一只手即被接住。
 * 实现「左手抛、右手接」。纯逻辑，零渲染依赖。hands 按固定 slot 0/1 传入。
 */
export class MagicBall {
  private active = false
  private flying = false
  private held = -1
  private pos: Vec2 = { x: 0.5, y: 0.5 }
  private vel: Vec2 = { x: 0, y: 0 }
  private since = 0

  update(hands: HandInput[], dt: number): BallState {
    if (!this.active) {
      const i = hands.findIndex((h) => h.present)
      if (i < 0) return { active: false, pos: { ...this.pos }, flying: false }
      this.active = true
      this.flying = false
      this.held = i
      this.pos = { ...hands[i].center }
      this.vel = { x: 0, y: 0 }
    }

    if (!this.flying) {
      let h = hands[this.held]
      if (!h || !h.present) {
        const j = hands.findIndex((x) => x.present)
        if (j >= 0) { this.held = j; h = hands[j] }
        else { this.flying = true; this.held = -1; this.vel = { x: 0, y: 0 }; this.since = 0 }
      }
      if (!this.flying && h) {
        this.pos = { ...h.center }
        if (Math.hypot(h.vel.x, h.vel.y) > THROW_SPEED) {
          this.flying = true
          this.held = -1
          this.since = 0
          this.vel = { x: h.vel.x * VEL_SCALE, y: h.vel.y * VEL_SCALE }
        }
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
            this.flying = false; this.held = i; this.pos = { ...h.center }; this.vel = { x: 0, y: 0 }
            break
          }
        }
      }
      if (this.flying && (this.pos.y > FLOOR_Y || this.pos.x < X_MIN || this.pos.x > X_MAX || this.since > MAX_FLIGHT)) {
        const j = hands.findIndex((h) => h.present)
        if (j >= 0) { this.flying = false; this.held = j; this.pos = { ...hands[j].center }; this.vel = { x: 0, y: 0 } }
        else { this.active = false }
      }
    }

    return { active: this.active, pos: { ...this.pos }, flying: this.flying }
  }
}
