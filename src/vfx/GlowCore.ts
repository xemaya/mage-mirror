import * as THREE from 'three'

/** 握持火球的体积感辉光核：加性混合的软球 sprite */
export class GlowCore {
  readonly mesh: THREE.Sprite
  constructor(color = new THREE.Color(0xffd27a)) {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, `#${color.getHexString()}`)
    g.addColorStop(0.7, 'rgba(255,90,0,0.5)')
    g.addColorStop(1, 'rgba(255,40,0,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128)
    const tex = new THREE.CanvasTexture(c)
    const mat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })
    this.mesh = new THREE.Sprite(mat)
    this.mesh.visible = false
  }
  /** anchor NDC；scale 为 NDC 直径；pulse 时间用于轻微呼吸 */
  update(anchorX: number, anchorY: number, scale: number, time: number) {
    this.mesh.visible = scale > 0.001
    const s = scale * (0.95 + 0.05 * Math.sin(time * 6))
    this.mesh.position.set(anchorX, anchorY, 0)
    this.mesh.scale.set(s, s, 1)
  }
}
