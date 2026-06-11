import * as THREE from 'three'
import { mulberry32 } from '../math'

const COUNT = 240

/** 加性混合火焰粒子云，锚定到一个 NDC 点；intensity 控火苗高度/数量 */
export class FireParticles {
  readonly points: THREE.Points
  private pos: Float32Array
  private seed: Float32Array
  private rnd = mulberry32(1337)

  constructor(color = new THREE.Color(0xff7a1a)) {
    const geo = new THREE.BufferGeometry()
    this.pos = new Float32Array(COUNT * 3)
    this.seed = new Float32Array(COUNT) // 每粒相位
    for (let i = 0; i < COUNT; i++) this.seed[i] = this.rnd()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    const mat = new THREE.PointsMaterial({
      size: 14, sizeAttenuation: false, color,
      transparent: true, opacity: 0.9, depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.visible = false
  }

  /** anchor: NDC; intensity 0..1; time 秒（确定性，由外部传入） */
  update(anchorX: number, anchorY: number, intensity: number, time: number) {
    this.points.visible = intensity > 0.01
    const rise = 0.10 + intensity * 0.45
    const spread = 0.05 + intensity * 0.06
    for (let i = 0; i < COUNT; i++) {
      const s = this.seed[i]
      const phase = (time * (0.6 + s * 0.8) + s) % 1     // 0..1 上升周期
      const sway = Math.sin((time + s * 6.28) * 3) * spread * (1 - phase)
      this.pos[i * 3 + 0] = anchorX + sway + (s - 0.5) * spread
      this.pos[i * 3 + 1] = anchorY + phase * rise
      this.pos[i * 3 + 2] = 0
    }
    ;(this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    ;(this.points.material as THREE.PointsMaterial).opacity = 0.5 + intensity * 0.5
  }
}
