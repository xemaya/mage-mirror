import * as THREE from 'three'
import { mulberry32 } from '../math'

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

/** 奇异博士风符文环:双圈描边+环带间 24 个随机笔画"符文"(种子 PRNG,确定性) */
export function makeRuneRingTexture(seed = 0xa11c): THREE.CanvasTexture {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const rnd = mulberry32(seed)
  g.translate(S / 2, S / 2)
  g.strokeStyle = 'rgba(255,210,130,1)'
  g.lineWidth = 3
  g.lineCap = 'round'
  g.beginPath(); g.arc(0, 0, S * 0.46, 0, Math.PI * 2); g.stroke()
  g.beginPath(); g.arc(0, 0, S * 0.36, 0, Math.PI * 2); g.stroke()
  const N = 24, r0 = S * 0.37, r1 = S * 0.45
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    g.save(); g.rotate(a); g.translate((r0 + r1) / 2, 0); g.rotate(Math.PI / 2)
    const w = (r1 - r0) * 0.42
    g.beginPath()
    const strokes = 2 + ((rnd() * 3) | 0)
    for (let s = 0; s < strokes; s++) {
      g.moveTo((rnd() - 0.5) * w, (rnd() - 0.5) * w * 1.6)
      g.lineTo((rnd() - 0.5) * w, (rnd() - 0.5) * w * 1.6)
    }
    if (rnd() < 0.4) g.arc(0, 0, w * 0.3 * rnd() + 1, 0, Math.PI * (0.5 + rnd()))
    g.stroke(); g.restore()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 环形亮带(冲击波/涟漪用) */
export function makeRingTexture(): THREE.CanvasTexture {
  const S = 128
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0.62, 'rgba(255,255,255,0)')
  g.addColorStop(0.78, 'rgba(255,240,200,1)')
  g.addColorStop(0.95, 'rgba(255,200,120,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** 符文碎片(尾迹粒子):随机短笔画+弧,飞行尾迹用 */
export function makeRuneShardTexture(seed = 0x5eed): THREE.CanvasTexture {
  const S = 64
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const rnd = mulberry32(seed)
  g.strokeStyle = 'rgba(255,225,160,1)'
  g.lineWidth = 5
  g.lineCap = 'round'
  g.beginPath()
  for (let s = 0; s < 3; s++) {
    g.moveTo(10 + rnd() * 44, 10 + rnd() * 44)
    g.lineTo(10 + rnd() * 44, 10 + rnd() * 44)
  }
  g.stroke()
  g.beginPath(); g.arc(32, 32, 8 + rnd() * 10, 0, Math.PI * (0.6 + rnd())); g.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
