import * as THREE from 'three'

/** 火焰团:白热核→黄→橙 的径向叠加(抄 zelda FLAME_TEX 配方) */
export function makeFlameTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const blob = (x: number, y: number, r: number, c0: string, c1: string) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, c0)
    gr.addColorStop(1, c1)
    g.fillStyle = gr
    g.fillRect(0, 0, 128, 128)
  }
  blob(64, 70, 60, 'rgba(255,120,30,0.95)', 'rgba(255,60,0,0)') // 宽橙底
  blob(64, 60, 38, 'rgba(255,190,80,0.95)', 'rgba(255,120,20,0)') // 黄中段
  blob(64, 58, 20, 'rgba(255,250,225,1)', 'rgba(255,220,130,0)') // 白热核
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 柔和径向辉光(抄 fable3d/kart glowTex) */
export function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,.7)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
