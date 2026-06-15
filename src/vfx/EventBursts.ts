// src/vfx/EventBursts.ts
import * as THREE from 'three'
import { makeGlowTexture, makeRingTexture } from './textures'
import { mulberry32 } from '../math'

type Dot = { sprite: THREE.Sprite; life: number; max: number; vx: number; vy: number; size: number; suckX?: number; suckY?: number }
type Ring = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; max: number; grow: number }

const SPARK_COLOR = new THREE.Color(2.0, 1.5, 0.6)
const SUCK_COLOR = new THREE.Color(1.4, 1.0, 0.45)

/**
 * 事件粒子:点燃火花/蓄力吸入(点池) + 抛出冲击波/接住涟漪(环池)。
 * 池化复用 + 种子 PRNG → harness 确定性回放。
 */
export class EventBursts {
  readonly group = new THREE.Group()
  private dots: Dot[] = []
  private rings: Ring[] = []
  private di = 0
  private ri = 0
  private rnd = mulberry32(0xbeef)

  constructor(dotCount = 160, ringCount = 6) {
    const glow = makeGlowTexture()
    for (let i = 0; i < dotCount; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, color: SPARK_COLOR.clone(),
      }))
      sprite.visible = false
      this.group.add(sprite)
      this.dots.push({ sprite, life: 0, max: 1, vx: 0, vy: 0, size: 0.05 })
    }
    const ringTex = makeRingTexture()
    for (let i = 0; i < ringCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: ringTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, color: new THREE.Color(1.8, 1.4, 0.7),
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
      mesh.visible = false
      this.group.add(mesh)
      this.rings.push({ mesh, mat, life: 0, max: 1, grow: 1 })
    }
    this.group.renderOrder = 6
  }

  private dot(): Dot { return this.dots[this.di++ % this.dots.length] }
  private ringSlot(): Ring { return this.rings[this.ri++ % this.rings.length] }

  /** 点燃:火花从掌心迸发 */
  emitSparks(x: number, y: number, n = 26) {
    for (let i = 0; i < n; i++) {
      const p = this.dot()
      const a = this.rnd() * Math.PI * 2
      const spd = 0.5 + this.rnd() * 0.9
      p.vx = Math.cos(a) * spd
      p.vy = Math.sin(a) * spd
      p.size = 0.03 + this.rnd() * 0.04
      p.max = p.life = 0.25 + this.rnd() * 0.3
      p.suckX = undefined
      p.sprite.position.set(x, y, 0)
      ;(p.sprite.material as THREE.SpriteMaterial).color.copy(SPARK_COLOR)
      p.sprite.visible = true
    }
  }

  /** 蓄力:外围生成、被吸向球心 */
  emitSuction(x: number, y: number, charge: number) {
    const p = this.dot()
    const a = this.rnd() * Math.PI * 2
    const r = 0.35 + this.rnd() * 0.2
    p.sprite.position.set(x + Math.cos(a) * r, y + Math.sin(a) * r, 0)
    p.suckX = x; p.suckY = y
    p.vx = 0; p.vy = 0
    p.size = 0.025 + 0.025 * charge
    p.max = p.life = 0.5
    ;(p.sprite.material as THREE.SpriteMaterial).color.copy(SUCK_COLOR)
    p.sprite.visible = true
  }

  /** 抛出冲击波:快速扩散的亮环 */
  emitShockwave(x: number, y: number) { this.fireRing(x, y, 0.35, 3.2) }

  /** 接住涟漪:慢一点、柔一点的环 */
  emitRipple(x: number, y: number) { this.fireRing(x, y, 0.5, 1.8) }

  private fireRing(x: number, y: number, max: number, grow: number) {
    const r = this.ringSlot()
    r.life = r.max = max
    r.grow = grow
    r.mesh.position.set(x, y, 0)
    r.mesh.scale.set(0.1, 0.1, 1)
    r.mat.opacity = 1
    r.mesh.visible = true
  }

  update(dt: number) {
    for (const p of this.dots) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) { p.sprite.visible = false; continue }
      const k = p.life / p.max
      if (p.suckX !== undefined) {
        const dx = p.suckX - p.sprite.position.x
        const dy = (p.suckY ?? 0) - p.sprite.position.y
        p.sprite.position.x += dx * dt * 6 // 越近越快的吸入
        p.sprite.position.y += dy * dt * 6
      } else {
        const damp = Math.exp(-3 * dt)
        p.vx *= damp; p.vy *= damp
        p.sprite.position.x += p.vx * dt
        p.sprite.position.y += p.vy * dt
      }
      p.sprite.scale.setScalar(p.size * (0.5 + k))
      ;(p.sprite.material as THREE.SpriteMaterial).opacity = k
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue
      r.life -= dt
      if (r.life <= 0) { r.mesh.visible = false; continue }
      const k = 1 - r.life / r.max // 0→1 扩散进度
      const d = 0.1 + r.grow * k
      r.mesh.scale.set(d, d, 1)
      r.mat.opacity = (1 - k) * (1 - k)
    }
  }
}
