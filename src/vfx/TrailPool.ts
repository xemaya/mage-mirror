import * as THREE from 'three'
import { makeGlowTexture, makeRuneShardTexture } from './textures'
import { mulberry32 } from '../math'

let GLOW: THREE.CanvasTexture | null = null
let SHARD: THREE.CanvasTexture | null = null

type P = { sprite: THREE.Sprite; life: number; max: number; vx: number; vy: number; size: number }

/**
 * 加性混合的火尾粒子池(抄 kart sprite-pool 配方)。火球飞行时沿轨迹喷发,
 * 留下渐隐的火色拖尾。随机用种子 PRNG → harness 可确定性回放。
 */
export class TrailPool {
  readonly group = new THREE.Group()
  private pool: P[] = []
  private idx = 0
  private rnd = mulberry32(0xfa11)
  private hot = new THREE.Color(2.0, 1.2, 0.5)
  private cool = new THREE.Color(1.6, 0.4, 0.1)
  private spiralA = 0 // 黄金角螺旋相位

  constructor(count = 240) {
    if (!GLOW) GLOW = makeGlowTexture()
    if (!SHARD) SHARD = makeRuneShardTexture()
    for (let i = 0; i < count; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: i % 2 ? SHARD : GLOW, // 一半符文碎片一半辉光
          transparent: true,
          depthWrite: false,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          color: this.hot.clone(),
          rotation: 0,
        }),
      )
      sprite.visible = false
      this.group.add(sprite)
      this.pool.push({ sprite, life: 0, max: 1, vx: 0, vy: 0, size: 0.1 })
    }
    this.group.renderOrder = 4
  }

  /** 在 NDC 点喷一颗尾迹粒子(黄金角螺旋分布出生点) */
  emit(x: number, y: number) {
    const p = this.pool[this.idx++ % this.pool.length]
    this.spiralA += 2.39996 // 黄金角
    const ang = this.rnd() * Math.PI * 2
    const spd = 0.05 + this.rnd() * 0.12
    p.vx = Math.cos(ang) * spd
    p.vy = Math.sin(ang) * spd - 0.05 // 略微上飘
    p.size = 0.06 + this.rnd() * 0.06
    p.max = 0.35 + this.rnd() * 0.25
    p.life = p.max
    p.sprite.position.set(x + Math.cos(this.spiralA) * 0.025, y + Math.sin(this.spiralA) * 0.025, 0)
    ;(p.sprite.material as THREE.SpriteMaterial).rotation = this.rnd() * Math.PI * 2
    p.sprite.visible = true
  }

  update(dt: number) {
    for (const p of this.pool) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) { p.sprite.visible = false; continue }
      const k = p.life / p.max // 1→0
      p.sprite.position.x += p.vx * dt
      p.sprite.position.y += p.vy * dt
      const s = p.size * (0.4 + k * 0.8)
      p.sprite.scale.set(s, s, 1)
      const mat = p.sprite.material as THREE.SpriteMaterial
      mat.opacity = k
      mat.color.copy(this.cool).lerp(this.hot, k) // 新→热白, 老→暗红
    }
  }
}
