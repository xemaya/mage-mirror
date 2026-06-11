import type { Vec2, SpellState, Projectile } from '../types'
import { stepProjectile } from './physics'

const THROW_SPEED = 1.8       // 触发抛出的挥手速度阈值（归一化/秒）
const THROW_VEL_SCALE = 0.6   // 抛射体初速 = 手速 × 此系数
const COOLDOWN = 0.45         // 抛出后多久火球回到手上（秒）
const THROW_GRAVITY = 0.4     // 火球飞行重力（小→更平直更酷）
const TTL = 2.5               // 抛射体寿命（秒）
const FLOOR_Y = 1.1
const X_MIN = -0.3
const X_MAX = 1.3

/**
 * 单手「握火球—挥手抛出」状态机。只吃手位置 + 速度 + 是否在画面，
 * 不依赖姿势识别（摊手/握拳难捕捉）。纯逻辑，零渲染依赖。
 */
export class ThrowSpell {
  private cooldown = 0
  private projectiles: Projectile[] = []
  private t = 0

  update(center: Vec2, velocity: Vec2, present: boolean, dt: number): SpellState {
    this.t += dt
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt)

    let armed = present && this.cooldown <= 0

    // 握着火球时快速挥手 → 抛出
    const speed = Math.hypot(velocity.x, velocity.y)
    if (armed && speed > THROW_SPEED) {
      this.projectiles.push({
        pos: { ...center },
        vel: { x: velocity.x * THROW_VEL_SCALE, y: velocity.y * THROW_VEL_SCALE },
        born: this.t,
      })
      this.cooldown = COOLDOWN
      armed = false
    }

    // 飞行积分 + 出界/超时清理
    this.projectiles = this.projectiles
      .map((p) => stepProjectile(p, dt, THROW_GRAVITY))
      .filter(
        (p) =>
          p.pos.y < FLOOR_Y &&
          p.pos.x > X_MIN &&
          p.pos.x < X_MAX &&
          this.t - p.born < TTL,
      )

    return {
      armed,
      anchor: { ...center },
      projectiles: this.projectiles.map((p) => ({ pos: { ...p.pos }, vel: { ...p.vel }, born: p.born })),
    }
  }
}
