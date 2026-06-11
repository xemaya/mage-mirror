import * as THREE from 'three'
import { makeFlameTexture, makeGlowTexture } from './textures'

let FLAME: THREE.CanvasTexture | null = null
let GLOW: THREE.CanvasTexture | null = null

/**
 * 一颗火球的视觉:两片交叉平面(火焰贴图,HDR 加性→吃 bloom)+ 一圈柔光晕。
 * 在 NDC 空间工作;scale 为 NDC 直径。HDR 色值 >1 让白核穿透 bloom 阈值发光。
 */
export class Fireball {
  readonly group = new THREE.Group()
  private planes: THREE.Mesh[] = []
  private glow: THREE.Sprite
  private phase: number

  constructor(phase = 0) {
    if (!FLAME) FLAME = makeFlameTexture()
    if (!GLOW) GLOW = makeGlowTexture()
    this.phase = phase

    const fmat = new THREE.MeshBasicMaterial({
      map: FLAME,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      color: new THREE.Color(1.9, 1.45, 1.05), // HDR>1 → 进 bloom
    })
    for (const rot of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.18), fmat)
      m.rotation.z = rot
      this.planes.push(m)
      this.group.add(m)
    }
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: GLOW,
        color: new THREE.Color(1.8, 0.9, 0.4),
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.group.add(this.glow)
    this.group.renderOrder = 5
    this.group.visible = false
  }

  /** x,y: NDC; diameter: NDC 直径; time: 秒(确定性) */
  update(x: number, y: number, diameter: number, time: number, visible: boolean) {
    this.group.visible = visible
    if (!visible) return
    this.group.position.set(x, y, 0)
    const t = time + this.phase
    // 双频呼吸 + 轻微旋转(火苗跳动)
    const sx = diameter * (1 + Math.sin(t * 13) * 0.1 + Math.sin(t * 27 + 1.3) * 0.05)
    const sy = diameter * (1 + Math.sin(t * 17 + 0.7) * 0.12)
    for (const p of this.planes) p.scale.set(sx, sy, 1)
    // 辉光晕相对火球直径缩放(NDC 空间里 1 单位=半屏，不能用固定值)
    this.glow.scale.setScalar(diameter * 1.9)
    this.group.rotation.z = Math.sin(t * 5) * 0.15
  }
}
