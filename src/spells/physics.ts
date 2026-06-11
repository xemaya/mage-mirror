import type { Projectile } from '../types'

/** 归一化坐标系下的重力（每秒² 的 y 增量） */
export const GRAVITY = 0.9

export function stepProjectile(p: Projectile, dt: number, gravity = GRAVITY): Projectile {
  const vy = p.vel.y + gravity * dt
  return {
    born: p.born,
    vel: { x: p.vel.x, y: vy },
    pos: { x: p.pos.x + p.vel.x * dt, y: p.pos.y + vy * dt },
  }
}
