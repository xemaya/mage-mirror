import type { GestureState, SpellState, SpellPhase, Projectile } from '../types'
import { clamp } from '../math'
import { stepProjectile } from './physics'

const THROW_SPEED = 1.2     // 松开瞬间速度阈值（归一化/秒）
const PROJECTILE_TTL = 2.5  // 秒
const FLOOR_Y = 1.05

export class FireSpell {
  private prevPhase: SpellPhase = 'idle'
  private projectiles: Projectile[] = []
  private t = 0

  update(g: GestureState, dt: number): SpellState {
    this.t += dt
    let phase: SpellPhase = 'idle'
    let intensity = 0
    const anchor = { ...g.palmCenter }

    if (g.pose === 'OPEN_PALM') { phase = 'flame'; intensity = clamp(g.palmHeight, 0, 1) }
    else if (g.pose === 'FIST') { phase = 'held'; intensity = 1 }

    // held → 松开(OPEN_PALM) 且够快 = 掷出
    const released = this.prevPhase === 'held' && phase === 'flame'
    const speed = Math.hypot(g.velocity.x, g.velocity.y)
    if (released && speed > THROW_SPEED) {
      this.projectiles.push({
        pos: { ...g.palmCenter },
        vel: { x: g.velocity.x * 0.5, y: g.velocity.y * 0.5 },
        born: this.t,
      })
      phase = 'thrown'
    }

    // 积分 + 清理
    this.projectiles = this.projectiles
      .map((p) => stepProjectile(p, dt))
      .filter((p) => p.pos.y < FLOOR_Y && this.t - p.born < PROJECTILE_TTL)

    this.prevPhase = phase === 'thrown' ? 'flame' : phase
    return { phase, anchor, intensity, projectiles: this.projectiles.map((p) => ({ ...p, pos: { ...p.pos }, vel: { ...p.vel } })) }
  }
}
