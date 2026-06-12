import * as THREE from 'three'

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uCharge;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  // 向上流动的双频翻滚噪声扰动半径 → 火舌
  float n = fbm(p * 3.0 + vec2(0.0, -uTime * 2.2)) * 0.55
          + fbm(p * 7.0 + vec2(uTime * 0.7, -uTime * 4.0)) * 0.25;
  float edge = r - n * 0.45;
  float body = smoothstep(0.95, 0.25, edge); // 火体
  float core = smoothstep(0.55, 0.05, edge); // 白热核
  float rim  = smoothstep(0.5, 1.0, r) * body; // fresnel 风边缘光
  vec3 col = vec3(1.25, 0.35, 0.06) * body
           + vec3(1.6, 1.1, 0.35) * core
           + vec3(2.2, 1.9, 1.5) * core * core  // HDR>1 喂 bloom
           + vec3(1.8, 0.6, 0.1) * rim * 0.8;
  col *= 0.85 + uCharge * 0.55; // 蓄力越满越亮
  float a = clamp(body * 1.2, 0.0, 1.0);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
}`

/**
 * shader 火核:fbm 噪声翻滚火焰 + fresnel 边缘光,HDR 色值喂 bloom。
 * 替代 v3 的两片贴图。NDC 空间;uTime 用确定性 time;charge 控大小与亮度。
 */
export class FireCore {
  readonly group = new THREE.Group()
  private mat: THREE.ShaderMaterial

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uCharge: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat)
    this.group.add(quad)
    this.group.renderOrder = 5
    this.group.visible = false
  }

  /** x,y: NDC; diameter: 基础 NDC 直径(内部按 charge 放大); time 秒(确定性) */
  update(x: number, y: number, diameter: number, time: number, charge: number, visible: boolean) {
    this.group.visible = visible
    if (!visible) return
    this.group.position.set(x, y, 0)
    const d = diameter * (1 + 0.5 * charge) * 1.35 // 火舌超出几何半径,留余量
    this.group.scale.set(d, d, 1)
    this.mat.uniforms.uTime.value = time
    this.mat.uniforms.uCharge.value = charge
  }
}
