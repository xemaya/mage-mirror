import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FireCore } from './FireCore'
import { TrailPool } from './TrailPool'
import { RuneRing } from './RuneRing'
import { EventBursts } from './EventBursts'
import { shake } from './shake'
import type { BallState } from '../types'

const BALL_D = 0.18           // 火球直径(NDC y 单位)
const TRAIL_PER_FRAME = 3
const SUCTION_EVERY = 3   // 持球时每 N 帧吸入一颗粒子

export class VfxScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.OrthographicCamera
  private composer: EffectComposer
  private ball = new FireCore()
  private trail = new TrailPool()
  private runes = new RuneRing()
  private bursts = new EventBursts()
  private frame = 0
  private bg?: THREE.Mesh
  private bgTex?: THREE.VideoTexture
  private video?: HTMLVideoElement
  private aspect = 1 // 画布宽高比 w/h
  private videoAspect = 0 // 视频固有宽高比(就绪后填)

  constructor(canvas: HTMLCanvasElement, opts: { preserveDrawingBuffer?: boolean } = {}) {
    this.renderer = new THREE.WebGLRenderer({
      canvas, alpha: true, antialias: true, preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
    })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.toneMapping = THREE.NoToneMapping
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10)
    this.scene.add(this.ball.group, this.trail.group, this.runes.group, this.bursts.group)

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 })
    this.composer = new EffectComposer(this.renderer, rt)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.35, 0.85))
    this.composer.addPass(new OutputPass())
    this.resize()
  }

  setVideo(video: HTMLVideoElement) {
    this.video = video
    this.bgTex = new THREE.VideoTexture(video)
    this.bgTex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({ map: this.bgTex, depthWrite: false, depthTest: false, toneMapped: false })
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
    this.bg.position.z = -5
    this.bg.renderOrder = -10
    this.scene.add(this.bg)
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight
    this.aspect = w / h
    this.renderer.setSize(w, h, false)
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.composer.setSize(w, h)
    // 方形像素的正交相机：x 跨 ±aspect, y 跨 ±1 → sprite 不被拉扁
    this.camera.left = -this.aspect; this.camera.right = this.aspect
    this.camera.top = 1; this.camera.bottom = -1
    this.camera.updateProjectionMatrix()
  }

  /** 把背景视频按 cover 铺满相机视锥(不变形),并镜像 */
  private layoutBackground() {
    if (!this.bg || !this.bgTex || !this.video || !this.video.videoWidth) return
    this.videoAspect = this.video.videoWidth / this.video.videoHeight
    this.bg.scale.set(2 * this.aspect, 2, 1) // 填满视锥(2aspect × 2)
    this.bg.scale.x *= -1 // 镜像，照镜子手感
    const Ac = this.aspect, Av = this.videoAspect
    const t = this.bgTex
    t.center.set(0.5, 0.5)
    if (Av > Ac) { t.repeat.set(Ac / Av, 1); t.offset.set((1 - Ac / Av) / 2, 0) }
    else { t.repeat.set(1, Av / Ac); t.offset.set(0, (1 - Av / Ac) / 2) }
  }

  /** 归一化图像坐标 → NDC：镜像 X + cover 裁剪(与视频显示一致) + y 翻转，方形像素 */
  private mapToNdc(px: number, py: number): [number, number] {
    const Ac = this.aspect, Av = this.videoAspect || Ac
    let u = 1 - px // 镜像
    let v = py
    if (Av > Ac) { const off = (1 - Ac / Av) / 2; u = (u - off) / (1 - 2 * off) }
    else { const off = (1 - Av / Ac) / 2; v = (v - off) / (1 - 2 * off) }
    return [(u * 2 - 1) * Ac, 1 - 2 * v]
  }

  /** ball: 全场唯一火球; time 秒(确定性,慢动作域); dt 秒(慢动作域); sinceThrow 秒(真实域,驱动震动) */
  render(ball: BallState, time: number, dt: number, sinceThrow = Infinity) {
    this.layoutBackground()
    this.frame++
    let nx = 0, ny = 0
    if (ball.active) { const [x, y] = this.mapToNdc(ball.pos.x, ball.pos.y); nx = x; ny = y }

    for (const e of ball.events) {
      if (e === 'ignite') { this.runes.deploy(); this.bursts.emitSparks(nx, ny) }
      if (e === 'throw') { this.runes.collapse(); this.bursts.emitShockwave(nx, ny) }
      if (e === 'catch') { this.bursts.emitRipple(nx, ny); this.runes.deploy() }
    }

    if (ball.active) {
      this.ball.update(nx, ny, BALL_D, time, ball.charge, true)
      if (ball.flying) {
        this.runes.collapse()
        for (let k = 0; k < TRAIL_PER_FRAME; k++) this.trail.emit(nx, ny)
      } else {
        if (this.runes.isHidden()) this.runes.deploy()
        if (this.frame % SUCTION_EVERY === 0) this.bursts.emitSuction(nx, ny, ball.charge)
      }
    } else {
      this.ball.update(0, 0, 0, time, 0, false)
      this.runes.hide()
    }
    this.runes.update(nx, ny, BALL_D * (1 + 0.5 * ball.charge), time, dt)
    this.bursts.update(dt)
    this.trail.update(dt)
    const s = shake(sinceThrow)
    this.camera.position.set(s.dx, s.dy, 0) // 相机静止位为原点;shake 假定此前提
    this.composer.render()
  }
}
