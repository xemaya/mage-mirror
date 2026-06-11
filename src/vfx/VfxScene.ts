import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { FireParticles } from './FireParticles'
import { GlowCore } from './GlowCore'
import type { SpellState } from '../types'

const imgToNdc = (x: number, y: number): [number, number] => [(1 - x) * 2 - 1, (1 - y) * 2 - 1]

type HandRig = { fire: FireParticles; core: GlowCore; throwFx: FireParticles }

export class VfxScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.OrthographicCamera
  private composer: EffectComposer
  private rigs: HandRig[] = []

  constructor(canvas: HTMLCanvasElement, opts: { preserveDrawingBuffer?: boolean } = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: !!opts.preserveDrawingBuffer })
    this.renderer.setClearColor(0x000000, 0) // 透明，露出底下视频
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10)
    for (let i = 0; i < 2; i++) {
      const rig: HandRig = { fire: new FireParticles(), core: new GlowCore(), throwFx: new FireParticles(new THREE.Color(0xff5a1a)) }
      this.scene.add(rig.fire.points, rig.core.mesh, rig.throwFx.points)
      this.rigs.push(rig)
    }
    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.9, 0.6, 0.1))
    this.resize()
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.composer.setSize(w, h)
  }

  /** states: 每只手一个 SpellState（最多 2）；time 秒，确定性传入 */
  render(states: SpellState[], time: number) {
    for (let i = 0; i < this.rigs.length; i++) {
      const rig = this.rigs[i]
      const st = states[i]
      if (!st || st.phase === 'idle') {
        rig.fire.update(0, 0, 0, time); rig.core.update(0, 0, 0, time)
      } else {
        const [ax, ay] = imgToNdc(st.anchor.x, st.anchor.y)
        if (st.phase === 'flame') { rig.fire.update(ax, ay, st.intensity, time); rig.core.update(0, 0, 0, time) }
        else { rig.core.update(ax, ay, 0.18 + st.intensity * 0.12, time); rig.fire.update(ax, ay, st.intensity * 0.5, time) }
      }
      // 抛射体：复用 throwFx 锚到第一颗（MVP 简化，多颗后续）
      const st2 = states[i]
      if (st2 && st2.projectiles.length) {
        const p = st2.projectiles[st2.projectiles.length - 1]
        const [px, py] = imgToNdc(p.pos.x, p.pos.y)
        rig.throwFx.update(px, py, 1, time)
      } else rig.throwFx.update(0, 0, 0, time)
    }
    this.composer.render()
  }
}
