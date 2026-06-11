import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Fireball } from './Fireball'
import { TrailPool } from './TrailPool'
import type { SpellState } from '../types'

/** 归一化图像坐标 → NDC：镜像 X(对齐镜像视频) + 翻转 Y(图像 y 向下→NDC 向上) */
const imgToNdc = (x: number, y: number): [number, number] => [(1 - x) * 2 - 1, (1 - y) * 2 - 1]

const CARRIED_D = 0.16
const THROWN_D = 0.12
const THROWN_POOL = 8
const TRAIL_PER_FRAME = 2

export class VfxScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.OrthographicCamera
  private composer: EffectComposer
  private carried: Fireball[] = []
  private thrown: Fireball[] = []
  private trail = new TrailPool()
  private bg?: THREE.Mesh

  constructor(canvas: HTMLCanvasElement, opts: { preserveDrawingBuffer?: boolean } = {}) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
    })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.NoToneMapping // 摄像头画面保持原样
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10)

    for (let i = 0; i < 2; i++) {
      const f = new Fireball(i * 3.7)
      this.carried.push(f)
      this.scene.add(f.group)
    }
    for (let i = 0; i < THROWN_POOL; i++) {
      const f = new Fireball(i * 1.9)
      this.thrown.push(f)
      this.scene.add(f.group)
    }
    this.scene.add(this.trail.group)

    // HalfFloat RT 让 HDR(>1)火色保留,bloom 才有层次
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 })
    this.composer = new EffectComposer(this.renderer, rt)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    // 阈值 0.85:普通摄像头画面不泛光,只有 HDR 火焰发光; 强度/半径收敛避免糊屏
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.35, 0.85))
    this.composer.addPass(new OutputPass())
    this.resize()
  }

  /** 接入摄像头视频作为场景背景(镜像),这样能看见自己 */
  setVideo(video: HTMLVideoElement) {
    const tex = new THREE.VideoTexture(video)
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({ map: tex, depthWrite: false, depthTest: false, toneMapped: false })
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
    this.bg.position.z = -5
    this.bg.scale.x = -1 // 镜像，照镜子手感
    this.bg.renderOrder = -10
    this.scene.add(this.bg)
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.composer.setSize(w, h)
  }

  /** states:每只手一个;time 秒(确定性);dt 秒(驱动拖尾衰减) */
  render(states: SpellState[], time: number, dt: number) {
    // 握持火球
    for (let i = 0; i < this.carried.length; i++) {
      const st = states[i]
      if (st && st.armed) {
        const [x, y] = imgToNdc(st.anchor.x, st.anchor.y)
        this.carried[i].update(x, y, CARRIED_D, time, true)
      } else {
        this.carried[i].update(0, 0, 0, time, false)
      }
    }

    // 抛出的火球(两手汇总到共享池)+ 火尾
    const flying = (states ?? []).flatMap((s) => (s ? s.projectiles : []))
    for (let i = 0; i < this.thrown.length; i++) {
      const p = flying[i]
      if (p) {
        const [x, y] = imgToNdc(p.pos.x, p.pos.y)
        this.thrown[i].update(x, y, THROWN_D, time, true)
        for (let k = 0; k < TRAIL_PER_FRAME; k++) this.trail.emit(x, y)
      } else {
        this.thrown[i].update(0, 0, 0, time, false)
      }
    }

    this.trail.update(dt)
    this.composer.render()
  }
}
