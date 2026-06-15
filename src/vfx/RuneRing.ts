// src/vfx/RuneRing.ts
import * as THREE from 'three'
import { makeRuneRingTexture } from './textures'

const DEPLOY_T = 0.35   // 展开时长(秒)
const COLLAPSE_T = 0.25 // 收拢时长(秒)
const SPIN = [0.9, -1.4] // 两环转速(rad/s),反向
const SIZE = [2.6, 2.0]  // 相对火球直径的倍率

type Mode = 'hidden' | 'deploy' | 'orbit' | 'collapse'

/**
 * 奇异博士风符文阵:双层反向旋转。三姿态:
 * deploy(点燃/接住后入场,带过亮爆闪) → orbit(持球环绕呼吸) → collapse(抛出时收拢熄灭)。
 * 全部由确定性 time/dt 驱动。
 */
export class RuneRing {
  readonly group = new THREE.Group()
  private rings: THREE.Mesh[] = []
  private mats: THREE.MeshBasicMaterial[] = []
  private mode: Mode = 'hidden'
  private modeT = 0

  constructor() {
    const tex = makeRuneRingTexture()
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        color: new THREE.Color(1.7, 1.3, 0.55), // HDR 琥珀,喂 bloom
      })
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
      this.rings.push(m)
      this.mats.push(mat)
      this.group.add(m)
    }
    this.group.renderOrder = 4
    this.group.visible = false
  }

  deploy() { this.mode = 'deploy'; this.modeT = 0 }
  collapse() { if (this.mode === 'deploy' || this.mode === 'orbit') { this.mode = 'collapse'; this.modeT = 0 } }
  hide() { this.mode = 'hidden' }
  isHidden() { return this.mode === 'hidden' }

  /** x,y: NDC; diameter: 当前火球直径(已含charge); time/dt: 慢动作域 */
  update(x: number, y: number, diameter: number, time: number, dt: number) {
    if (this.mode === 'hidden') { this.group.visible = false; return }
    this.modeT += dt
    this.group.visible = true
    this.group.position.set(x, y, 0)
    let scale = 1
    let opacity = 0.85
    let spinBoost = 0
    if (this.mode === 'deploy') {
      const k = Math.min(1, this.modeT / DEPLOY_T)
      scale = 0.3 + 0.7 * k
      opacity = 1.0 - 0.15 * k // 入场略过亮 → 爆闪感
      spinBoost = (1 - k) * 3  // 入场快速旋转
      if (k >= 1) this.mode = 'orbit'
    } else if (this.mode === 'collapse') {
      const k = Math.min(1, this.modeT / COLLAPSE_T)
      scale = 1 - 0.75 * k
      opacity = Math.min(1, (1 - k) * 1.2) // 收拢时短暂提亮再熄灭
      if (k >= 1) { this.mode = 'hidden'; this.group.visible = false; return }
    } else {
      opacity = 0.75 + Math.sin(time * 2.1) * 0.15 // 环绕呼吸
    }
    for (let i = 0; i < 2; i++) {
      const d = diameter * SIZE[i] * scale
      this.rings[i].scale.set(d, d, 1)
      this.rings[i].rotation.z = time * SPIN[i] + spinBoost * (i === 0 ? 1 : -1)
      this.mats[i].opacity = opacity
    }
  }
}
