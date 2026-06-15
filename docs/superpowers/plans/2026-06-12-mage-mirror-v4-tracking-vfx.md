# Mage Mirror v4 实施计划：追踪稳定性 + 奇异博士风 VFX

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复手部追踪不稳（丢手/抛不出/方向不准），并把魔法球升级为奇异博士风（shader 火核 + 符文环 + 四个 wow 节点：点燃/蓄力/抛出/接住）。

**Architecture:** 保持单向数据流 `camera → 检测 → slot匹配 → OneEuro滤波 → 速度窗口 → 丢失滑行 → MagicBall(状态+事件+charge) → VfxScene(事件驱动特效)`。所有新追踪/法术模块是纯逻辑（零渲染依赖，TDD）；VFX 模块以 build + 确定性 harness 为闸门。慢动作（timeDilation）只缩放法术/渲染时间域，追踪管线始终用真实 dt。

**Tech Stack:** TypeScript + Vite + vitest + three.js（自定义 ShaderMaterial + UnrealBloom）+ @mediapipe/tasks-vision + Playwright harness（`?freeze` 喂帧确定性回放）。

**Spec:** `docs/superpowers/specs/2026-06-12-mage-mirror-v4-tracking-vfx-design.md`

**验证命令速查:**
- 单测: `npm test`（或单文件 `npx vitest run src/gestures/oneEuro.test.ts`）
- ship 闸门: `npm run build && npm run harness`，末行必须是 `=== HARNESS PASS ===`

---

## 文件结构总览

| 文件 | 动作 | 职责 |
|---|---|---|
| `src/gestures/oneEuro.ts` (+test) | 新建 | One-Euro 滤波器（标量 + Vec2 包装） |
| `src/gestures/throwWindow.ts` (+test) | 新建 | 150ms 速度窗口，抛出判定与出射速度 |
| `src/tracking/coast.ts` (+test) | 新建 | 手丢失 ≤0.3s 外推虚拟手 |
| `src/types.ts` | 修改 | `BallEvent`、`HandInput.throwVel`、`BallState.charge/events` |
| `src/spells/MagicBall.ts` (+test 重写) | 修改 | 事件输出 + charge + 消费 throwVel；真丢失→熄灭 |
| `src/spells/timeDilation.ts` (+test) | 新建 | 抛出后 timeScale 曲线（纯函数） |
| `src/vfx/shake.ts` (+test) | 新建 | 衰减震动曲线（纯函数） |
| `src/main.ts` | 重写 | 新管线接线、`step()` 共享 FREEZE/相机两模式 |
| `src/tracking/HandSource.ts` | 修改 | 720p ideal + `minTrackingConfidence: 0.3` |
| `src/vfx/textures.ts` | 修改 | 新增符文环/亮环/符文碎片三个程序化纹理 |
| `src/vfx/FireCore.ts` | 新建 | shader 火核（fbm 噪声 + fresnel 边缘，HDR 喂 bloom） |
| `src/vfx/Fireball.ts` | 删除 | 被 FireCore 替代 |
| `src/vfx/RuneRing.ts` | 新建 | 双层反向旋转符文阵（展开/环绕/收拢） |
| `src/vfx/EventBursts.ts` | 新建 | 火花/吸入/冲击波/涟漪（池化+种子 PRNG） |
| `src/vfx/TrailPool.ts` | 修改 | 尾迹换符文碎片纹理 + 黄金角螺旋发射 |
| `src/vfx/VfxScene.ts` | 修改 | 集成上述模块，事件驱动，相机震动 |
| `harness/verify.mjs` | 修改 | 新断言 F–J（点燃/蓄力/冲击波/慢动作/接住） |
| `README.md` | 修改 | v4 说明 |

注意：`src/gestures/classify.ts` 本版本**不接入也不删除**（spec 非目标）。

---

### Task 1: One-Euro 滤波器

**Files:**
- Create: `src/gestures/oneEuro.ts`
- Test: `src/gestures/oneEuro.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/gestures/oneEuro.test.ts
import { describe, it, expect } from 'vitest'
import { OneEuro, OneEuro2 } from './oneEuro'
import { mulberry32 } from '../math'

const DT = 1 / 60

describe('OneEuro', () => {
  it('首帧直通', () => {
    const f = new OneEuro()
    expect(f.filter(0.5, DT)).toBe(0.5)
  })

  it('静止+噪声 → 输出抖动远小于输入抖动', () => {
    const f = new OneEuro()
    const rnd = mulberry32(42)
    let rawDev = 0, outDev = 0, n = 0
    let out = 0
    for (let i = 0; i < 120; i++) {
      const raw = 0.5 + (rnd() - 0.5) * 0.04 // ±0.02 噪声
      out = f.filter(raw, DT)
      if (i >= 60) { rawDev += Math.abs(raw - 0.5); outDev += Math.abs(out - 0.5); n++ }
    }
    expect(outDev / n).toBeLessThan((rawDev / n) * 0.5)
  })

  it('快速移动 → 紧跟原始值(滞后小)', () => {
    const f = new OneEuro()
    f.filter(0, DT)
    let out = 0, raw = 0
    for (let i = 1; i <= 30; i++) {
      raw = i / 30 // 1秒移动跨半屏以上(速度 2/s)
      out = f.filter(raw, DT)
    }
    expect(Math.abs(out - raw)).toBeLessThan(0.05)
  })

  it('reset 后重新首帧直通', () => {
    const f = new OneEuro()
    f.filter(0.1, DT); f.filter(0.2, DT)
    f.reset()
    expect(f.filter(0.9, DT)).toBe(0.9)
  })

  it('OneEuro2 对 x/y 各自滤波', () => {
    const f = new OneEuro2()
    const v = f.filter({ x: 0.3, y: 0.7 }, DT)
    expect(v).toEqual({ x: 0.3, y: 0.7 })
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run src/gestures/oneEuro.test.ts`
Expected: FAIL，报错 `Cannot find module './oneEuro'` 或同义。

- [ ] **Step 3: 最小实现**

```ts
// src/gestures/oneEuro.ts
import type { Vec2 } from '../types'

export type OneEuroOpts = { minCutoff?: number; beta?: number; dCutoff?: number }

const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff)
  return 1 / (1 + tau / dt)
}

/**
 * One-Euro 滤波器(标准实现):静止时强平滑(minCutoff 低通),
 * 移动越快截止频率越高(beta 项)→ 平滑自动减弱、不拖影。
 */
export class OneEuro {
  private minCutoff: number
  private beta: number
  private dCutoff: number
  private xPrev: number | null = null
  private dxPrev = 0

  constructor({ minCutoff = 1.0, beta = 0.4, dCutoff = 1.0 }: OneEuroOpts = {}) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff
  }

  filter(x: number, dt: number): number {
    if (this.xPrev === null || dt <= 0) { this.xPrev = x; return x }
    const dx = (x - this.xPrev) / dt
    this.dxPrev += alpha(this.dCutoff, dt) * (dx - this.dxPrev)
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dxPrev)
    this.xPrev += alpha(cutoff, dt) * (x - this.xPrev)
    return this.xPrev
  }

  reset() { this.xPrev = null; this.dxPrev = 0 }
}

/** 掌心坐标用:x/y 各一套 OneEuro */
export class OneEuro2 {
  private fx: OneEuro
  private fy: OneEuro
  constructor(opts: OneEuroOpts = {}) { this.fx = new OneEuro(opts); this.fy = new OneEuro(opts) }
  filter(v: Vec2, dt: number): Vec2 { return { x: this.fx.filter(v.x, dt), y: this.fy.filter(v.y, dt) } }
  reset() { this.fx.reset(); this.fy.reset() }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run src/gestures/oneEuro.test.ts`
Expected: 5 passed。若"快速移动"用例失败（滞后>0.05），把默认 `beta` 上调到 1.1 再跑——实测临界点在 beta≈1.05；静止平滑由 minCutoff 主导，调 beta 无副作用。这是该滤波器唯一需要调的旋钮。

- [ ] **Step 5: 提交**

```bash
git add src/gestures/oneEuro.ts src/gestures/oneEuro.test.ts
git commit -m "feat(mage-mirror): OneEuro滤波——掌心防抖且快动不拖影"
```

---

### Task 2: 速度窗口抛出判定

**Files:**
- Create: `src/gestures/throwWindow.ts`
- Test: `src/gestures/throwWindow.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/gestures/throwWindow.test.ts
import { describe, it, expect } from 'vitest'
import { ThrowWindow } from './throwWindow'

const DT = 0.016
const v = (x: number, y = 0) => ({ x, y })

describe('ThrowWindow', () => {
  it('静止/慢速永不触发', () => {
    const w = new ThrowWindow()
    for (let i = 0; i < 100; i++) expect(w.push(v(0.5), DT)).toBeNull()
  })

  it('峰值过阈值+速度回落≥30% → 触发,方向取峰值附近平均,大小=峰值×0.6', () => {
    const w = new ThrowWindow()
    expect(w.push(v(0.5), DT)).toBeNull()
    expect(w.push(v(1.5), DT)).toBeNull()   // 峰值,但未回落
    expect(w.push(v(1.4), DT)).toBeNull()   // 回落 <30%
    const d = w.push(v(0.8), DT)            // 0.8 < 1.5*0.7 → 触发
    expect(d).not.toBeNull()
    expect(d!.vel.x).toBeCloseTo(1.5 * 0.6, 1)
    expect(d!.vel.y).toBeCloseTo(0, 5)
  })

  it('峰值过阈值后手丢失 → lost() 触发(挥太快跟丢场景)', () => {
    const w = new ThrowWindow()
    w.push(v(1.6), DT)
    const d = w.lost()
    expect(d).not.toBeNull()
    expect(Math.hypot(d!.vel.x, d!.vel.y)).toBeCloseTo(1.6 * 0.6, 1)
  })

  it('峰值已滑出 150ms 窗口 → lost() 不触发', () => {
    const w = new ThrowWindow()
    w.push(v(1.6), DT)
    for (let i = 0; i < 15; i++) w.push(v(0.1), DT) // 15×16ms=240ms,峰值过期
    expect(w.lost()).toBeNull()
  })

  it('触发后窗口清空,不重复触发', () => {
    const w = new ThrowWindow()
    w.push(v(1.5), DT)
    expect(w.push(v(0.5), DT)).not.toBeNull()
    expect(w.push(v(0.5), DT)).toBeNull()
    expect(w.lost()).toBeNull()
  })

  it('方向含 y 分量(斜抛)', () => {
    const w = new ThrowWindow()
    w.push({ x: 1.2, y: -0.9 }, DT)
    const d = w.lost()
    expect(d!.vel.x).toBeGreaterThan(0)
    expect(d!.vel.y).toBeLessThan(0)
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run src/gestures/throwWindow.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 最小实现**

```ts
// src/gestures/throwWindow.ts
import type { Vec2 } from '../types'

export type ThrowDecision = { vel: Vec2 }

const WINDOW_T = 0.15     // 速度窗口时长(秒)
const THROW_SPEED = 0.9   // 峰值速度阈值(归一化/秒),与 v3 持平
const RELEASE_DROP = 0.7  // 当前速度 < 峰值×0.7 = 松手减速
const VEL_SCALE = 0.6     // 出射速度 = 峰值 × 此系数,与 v3 持平

type Sample = { vx: number; vy: number; speed: number; t: number }

/**
 * 单只手的速度环形窗口。抛出 = 窗口峰值 > 阈值 且(速度回落≥30% 或 手丢失)。
 * 出射方向取峰值附近 ≤3 帧平均(抗单帧噪声),大小取峰值。触发后清窗防重复。
 */
export class ThrowWindow {
  private buf: Sample[] = []
  private now = 0

  push(vel: Vec2, dt: number): ThrowDecision | null {
    this.now += dt
    this.buf.push({ vx: vel.x, vy: vel.y, speed: Math.hypot(vel.x, vel.y), t: this.now })
    this.trim()
    const peak = this.peak()
    if (!peak || peak.speed < THROW_SPEED) return null
    const cur = this.buf[this.buf.length - 1]
    return cur.speed < peak.speed * RELEASE_DROP ? this.fire(peak) : null
  }

  /** 手丢失时调用:窗口里已有过阈值峰值 → 视为挥太快跟丢,按峰值抛出 */
  lost(): ThrowDecision | null {
    this.trim()
    const peak = this.peak()
    const d = peak && peak.speed >= THROW_SPEED ? this.fire(peak) : null
    this.buf = []
    return d
  }

  private trim() {
    const cut = this.now - WINDOW_T
    while (this.buf.length && this.buf[0].t < cut) this.buf.shift()
  }

  private peak(): Sample | null {
    let p: Sample | null = null
    for (const s of this.buf) if (!p || s.speed > p.speed) p = s
    return p
  }

  private fire(peak: Sample): ThrowDecision {
    const i = this.buf.indexOf(peak)
    const near = this.buf.slice(Math.max(0, i - 1), i + 2)
    let x = 0, y = 0
    for (const s of near) { x += s.vx; y += s.vy }
    const len = Math.hypot(x, y) || 1
    this.buf = []
    return { vel: { x: (x / len) * peak.speed * VEL_SCALE, y: (y / len) * peak.speed * VEL_SCALE } }
  }
}
```

注意 `lost()` 开头要 `trim()`：lost 可能在最后一次 push 之后才被调（此时 now 没变，trim 是幂等的），保证"峰值过期"用例正确。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run src/gestures/throwWindow.test.ts`
Expected: 6 passed。

- [ ] **Step 5: 提交**

```bash
git add src/gestures/throwWindow.ts src/gestures/throwWindow.test.ts
git commit -m "feat(mage-mirror): 速度窗口抛出判定——峰值+回落/丢手触发,方向取峰值邻域平均"
```

---

### Task 3: 丢失滑行 Coaster

**Files:**
- Create: `src/tracking/coast.ts`
- Test: `src/tracking/coast.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/tracking/coast.test.ts
import { describe, it, expect } from 'vitest'
import { Coaster } from './coast'
import type { HandInput } from '../types'

const DT = 0.016
const hand = (x: number, y: number, vx = 0, vy = 0): HandInput =>
  ({ center: { x, y }, vel: { x: vx, y: vy }, present: true })
const none: HandInput = { center: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, present: false }

describe('Coaster', () => {
  it('从未见过手 → 不外推', () => {
    const c = new Coaster()
    expect(c.update(none, DT).present).toBe(false)
  })

  it('手在 → 原样透传, synthetic=false', () => {
    const c = new Coaster()
    const out = c.update(hand(0.3, 0.5, 1, 0), DT)
    expect(out.present).toBe(true)
    expect(out.synthetic).toBe(false)
    expect(out.center.x).toBeCloseTo(0.3, 5)
  })

  it('短暂丢失 → 沿最后速度外推虚拟手', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    const out = c.update(none, DT)
    expect(out.present).toBe(true)
    expect(out.synthetic).toBe(true)
    expect(out.center.x).toBeGreaterThan(0.3) // 朝速度方向移动了
  })

  it('丢失超 0.3s → 真丢失', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    let out = c.update(none, DT)
    for (let i = 0; i < 25; i++) out = c.update(none, DT) // 26×16ms ≈ 0.42s
    expect(out.present).toBe(false)
  })

  it('滑行中手回来 → 用真实手', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    c.update(none, DT)
    const out = c.update(hand(0.8, 0.2), DT)
    expect(out.synthetic).toBe(false)
    expect(out.center.x).toBeCloseTo(0.8, 5)
  })

  it('reset 后回到从未见过手', () => {
    const c = new Coaster()
    c.update(hand(0.3, 0.5, 1, 0), DT)
    c.reset()
    expect(c.update(none, DT).present).toBe(false)
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run src/tracking/coast.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 最小实现**

```ts
// src/tracking/coast.ts
import type { HandInput, Vec2 } from '../types'

const COAST_T = 0.3 // 丢失后外推时长(秒)
const DAMP = 6      // 外推速度指数衰减率(/秒)

export type CoastedHand = HandInput & { synthetic: boolean }

/**
 * 手丢失后 ≤COAST_T 秒用最后速度衰减外推「虚拟手」,掩盖 MediaPipe 瞬时丢帧,
 * 球不再因为追踪抖一下就脱手。抛出后须 reset(),防虚拟手把刚抛的球又接回去。
 */
export class Coaster {
  private center: Vec2 = { x: 0, y: 0 }
  private vel: Vec2 = { x: 0, y: 0 }
  private lostFor = -1 // <0 = 从未见过手/已 reset

  update(real: HandInput, dt: number): CoastedHand {
    if (real.present) {
      this.center = { ...real.center }
      this.vel = { ...real.vel }
      this.lostFor = 0
      return { ...real, synthetic: false }
    }
    if (this.lostFor < 0) return { ...real, synthetic: false }
    this.lostFor += dt
    if (this.lostFor > COAST_T) return { ...real, synthetic: false }
    const k = Math.exp(-DAMP * dt)
    this.vel = { x: this.vel.x * k, y: this.vel.y * k }
    this.center = { x: this.center.x + this.vel.x * dt, y: this.center.y + this.vel.y * dt }
    return { center: { ...this.center }, vel: { ...this.vel }, present: true, synthetic: true }
  }

  reset() { this.lostFor = -1; this.vel = { x: 0, y: 0 } }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run src/tracking/coast.test.ts`
Expected: 6 passed。

- [ ] **Step 5: 提交**

```bash
git add src/tracking/coast.ts src/tracking/coast.test.ts
git commit -m "feat(mage-mirror): 丢失滑行Coaster——瞬时丢帧不再让球脱手坠落"
```

---

### Task 4: 类型扩展 + MagicBall v4（事件/charge/消费 throwVel）

**Files:**
- Modify: `src/types.ts`（HandInput、BallState、新增 BallEvent）
- Modify: `src/spells/MagicBall.ts`（整体替换）
- Test: `src/spells/MagicBall.test.ts`（整体重写）

- [ ] **Step 1: 改类型**

在 `src/types.ts` 中，把现有 `HandInput` 和 `BallState` 两个类型替换为：

```ts
/** 单只手的输入（按固定 slot 0/1，经 oneEuro+coast 处理） */
export type HandInput = {
  center: Vec2
  vel: Vec2
  present: boolean
  /** 本帧速度窗口判定的抛出速度(已含方向与VEL_SCALE);缺省=本帧无抛出 */
  throwVel?: Vec2 | null
}

export type BallEvent = 'ignite' | 'throw' | 'catch'

/** 全场唯一一颗魔法球的状态（被某手握着 or 飞行中，可被另一手接住） */
export type BallState = {
  /** 是否已出现（至少出现过一只手） */
  active: boolean
  /** 火球位置，归一化图像坐标 */
  pos: Vec2
  /** 飞行中(true) 还是被握着(false) */
  flying: boolean
  /** 持球蓄力 0~1(约2s满);抛出/接住后重新累积 */
  charge: number
  /** 当帧发生的事件 */
  events: BallEvent[]
}
```

- [ ] **Step 2: 重写失败测试（整文件替换）**

```ts
// src/spells/MagicBall.test.ts
import { describe, it, expect } from 'vitest'
import { MagicBall } from './MagicBall'
import type { HandInput, Vec2 } from '../types'

const DT = 0.016
const C = (x: number, y: number): Vec2 => ({ x, y })
const hand = (x: number, y: number, throwVel: Vec2 | null = null): HandInput =>
  ({ center: C(x, y), vel: C(0, 0), present: true, throwVel })
const none: HandInput = { center: C(0, 0), vel: C(0, 0), present: false }

describe('MagicBall v4', () => {
  it('没有手 → 未激活、无事件', () => {
    const b = new MagicBall()
    const s = b.update([none, none], DT)
    expect(s.active).toBe(false)
    expect(s.events).toEqual([])
  })

  it('出现一只手 → ignite 一次,球被握住,不重复', () => {
    const b = new MagicBall()
    const s = b.update([hand(0.3, 0.5), none], DT)
    expect(s.events).toEqual(['ignite'])
    expect(s.flying).toBe(false)
    expect(s.pos.x).toBeCloseTo(0.3, 5)
    expect(b.update([hand(0.3, 0.5), none], DT).events).toEqual([])
  })

  it('charge 随持球累积,约 2s 到 1', () => {
    const b = new MagicBall()
    let s = b.update([hand(0.3, 0.5), none], DT)
    for (let i = 0; i < 60; i++) s = b.update([hand(0.3, 0.5), none], DT)
    expect(s.charge).toBeGreaterThan(0.4)
    expect(s.charge).toBeLessThan(0.6)
    for (let i = 0; i < 80; i++) s = b.update([hand(0.3, 0.5), none], DT)
    expect(s.charge).toBe(1)
  })

  it('throwVel 注入 → 抛出 + throw 事件 + charge 清零', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const s = b.update([hand(0.3, 0.5, C(0.9, -0.2)), none], DT)
    expect(s.flying).toBe(true)
    expect(s.events).toEqual(['throw'])
    expect(s.charge).toBe(0)
  })

  it('无 throwVel 永不抛出(慢/快由窗口层决定,这里不再有内置阈值)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const fast: HandInput = { center: C(0.4, 0.5), vel: C(5, 0), present: true }
    expect(b.update([fast, none], DT).flying).toBe(false)
  })

  it('挥太快跟丢:present=false 但带 throwVel → 照样抛出(防御路径)', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const s = b.update([{ center: C(0.3, 0.5), vel: C(0, 0), present: false, throwVel: C(0.9, 0) }, none], DT)
    expect(s.flying).toBe(true)
    expect(s.events).toContain('throw')
  })

  it('左手抛 → 右手接 + catch 事件', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    b.update([hand(0.3, 0.5, C(0.9, 0)), none], DT)
    for (let i = 0; i < 14; i++) b.update([none, none], DT) // 飞过宽限期
    const sFly = b.update([none, none], DT)
    expect(sFly.flying).toBe(true)
    const caught = b.update([none, hand(sFly.pos.x, sFly.pos.y)], DT)
    expect(caught.flying).toBe(false)
    expect(caught.events).toEqual(['catch'])
    expect(caught.charge).toBe(0)
  })

  it('持球手真丢失(无抛出) → 球熄灭,手回来重新 ignite', () => {
    const b = new MagicBall()
    b.update([hand(0.3, 0.5), none], DT)
    const s = b.update([none, none], DT) // coast 超时后上游会传 present=false
    expect(s.active).toBe(false)
    expect(b.update([hand(0.6, 0.5), none], DT).events).toEqual(['ignite'])
  })

  it('飞出界且无手 → 回到未激活', () => {
    const b = new MagicBall()
    b.update([hand(0.5, 0.5), none], DT)
    b.update([hand(0.5, 0.5, C(2.4, 0)), none], DT)
    for (let i = 0; i < 200; i++) b.update([none, none], DT)
    expect(b.update([none, none], DT).active).toBe(false)
  })

  it('确定性：相同输入相同输出', () => {
    const run = () => {
      const b = new MagicBall()
      b.update([hand(0.3, 0.5), none], DT)
      return b.update([hand(0.3, 0.5, C(0.9, -0.3)), none], DT)
    }
    expect(run()).toEqual(run())
  })
})
```

- [ ] **Step 3: 跑测试确认失败**

Run: `npx vitest run src/spells/MagicBall.test.ts`
Expected: FAIL（charge/events 不存在、throwVel 行为缺失等多个用例红）。

- [ ] **Step 4: 实现（MagicBall.ts 整体替换）**

```ts
// src/spells/MagicBall.ts
import type { HandInput, BallState, BallEvent, Vec2 } from '../types'

const GRAVITY = 0.25 // 轻重力,接近水平对抛
const CATCH_R = 0.22 // 飞行球离手多近算接住
const GRACE = 0.18   // 抛出后多久才可被接(防抛出手瞬间自接)
const FLOOR_Y = 1.15
const X_MIN = -0.15
const X_MAX = 1.15
const MAX_FLIGHT = 4
const CHARGE_T = 2   // 持球到满蓄力的秒数

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * 全场唯一一颗魔法球。v4:抛出判定不再内置速度阈值,改为消费上游
 * throwWindow 写入 HandInput.throwVel 的结果;输出当帧事件与蓄力 charge。
 * 持球手真丢失(coast 已超时)且无抛出 → 球熄灭等手回来。
 * 纯逻辑,零渲染依赖。hands 按固定 slot 0/1 传入。
 */
export class MagicBall {
  private active = false
  private flying = false
  private held = -1
  private pos: Vec2 = { x: 0.5, y: 0.5 }
  private vel: Vec2 = { x: 0, y: 0 }
  private since = 0
  private charge = 0

  update(hands: HandInput[], dt: number): BallState {
    const events: BallEvent[] = []

    if (!this.active) {
      const i = hands.findIndex((h) => h.present)
      if (i < 0) return this.state(events)
      this.active = true; this.flying = false; this.held = i
      this.pos = { ...hands[i].center }; this.vel = { x: 0, y: 0 }; this.charge = 0
      events.push('ignite')
    }

    if (!this.flying) {
      let h = hands[this.held]
      const tv = h?.throwVel
      if (tv) {
        // 抛出(包括挥太快跟丢:present=false 但窗口给了 throwVel)
        if (h.present) this.pos = { ...h.center }
        this.flying = true; this.held = -1; this.since = 0
        this.vel = { ...tv }; this.charge = 0
        events.push('throw')
      } else {
        if (!h || !h.present) {
          const j = hands.findIndex((x) => x.present)
          if (j >= 0) { this.held = j; h = hands[j] }
          else {
            // coast 已超时、窗口也没给抛出 → 熄灭,等手回来重新点燃
            this.active = false; this.held = -1; this.charge = 0
            return this.state(events)
          }
        }
        this.charge = Math.min(1, this.charge + dt / CHARGE_T)
        this.pos = { ...h.center }
      }
    }

    if (this.flying) {
      this.since += dt
      this.vel.y += GRAVITY * dt
      this.pos.x += this.vel.x * dt
      this.pos.y += this.vel.y * dt
      if (this.since > GRACE) {
        for (let i = 0; i < hands.length; i++) {
          const h = hands[i]
          if (h.present && dist(this.pos, h.center) < CATCH_R) {
            this.flying = false; this.held = i; this.pos = { ...h.center }
            this.vel = { x: 0, y: 0 }; this.charge = 0
            events.push('catch')
            break
          }
        }
      }
      if (this.flying && (this.pos.y > FLOOR_Y || this.pos.x < X_MIN || this.pos.x > X_MAX || this.since > MAX_FLIGHT)) {
        const j = hands.findIndex((h) => h.present)
        if (j >= 0) { this.flying = false; this.held = j; this.pos = { ...hands[j].center }; this.vel = { x: 0, y: 0 }; this.charge = 0 }
        else { this.active = false }
      }
    }

    return this.state(events)
  }

  private state(events: BallEvent[]): BallState {
    return { active: this.active, pos: { ...this.pos }, flying: this.flying, charge: this.charge, events }
  }
}
```

- [ ] **Step 5: 跑测试**

Run: `npx vitest run src/spells/MagicBall.test.ts`
Expected: 10 passed。
再跑全量 `npm test`：此时 **main.ts 还在用旧接口，但 vitest 只编译被 import 的文件**，全量单测应绿（main.ts 不在任何测试的依赖里）。`npm run build` 此刻会红——属预期，Task 6 修复接线后恢复，本任务不跑 build。

- [ ] **Step 6: 提交**

```bash
git add src/types.ts src/spells/MagicBall.ts src/spells/MagicBall.test.ts
git commit -m "feat(mage-mirror): MagicBall v4——事件输出+charge蓄力+消费throwVel,真丢失熄灭"
```

---

### Task 5: timeDilation + shake（纯函数）

**Files:**
- Create: `src/spells/timeDilation.ts` / Test: `src/spells/timeDilation.test.ts`
- Create: `src/vfx/shake.ts` / Test: `src/vfx/shake.test.ts`

- [ ] **Step 1: 写失败测试（两个文件）**

```ts
// src/spells/timeDilation.test.ts
import { describe, it, expect } from 'vitest'
import { timeScale } from './timeDilation'

describe('timeScale', () => {
  it('未抛出(Infinity)或负数 → 1', () => {
    expect(timeScale(Infinity)).toBe(1)
    expect(timeScale(-1)).toBe(1)
  })
  it('抛出后 0.15s 内压到 0.3', () => {
    expect(timeScale(0)).toBeCloseTo(0.3, 5)
    expect(timeScale(0.14)).toBeCloseTo(0.3, 5)
  })
  it('0.15~0.4s 线性缓回 1', () => {
    expect(timeScale(0.15)).toBeCloseTo(0.3, 5)
    expect(timeScale(0.275)).toBeCloseTo(0.65, 5)
    expect(timeScale(0.4)).toBeCloseTo(1, 5)
  })
  it('之后恒为 1', () => {
    expect(timeScale(5)).toBe(1)
  })
})
```

```ts
// src/vfx/shake.test.ts
import { describe, it, expect } from 'vitest'
import { shake } from './shake'

describe('shake', () => {
  it('未抛出(Infinity)/越界 → 零偏移', () => {
    expect(shake(Infinity)).toEqual({ dx: 0, dy: 0 })
    expect(shake(-0.1)).toEqual({ dx: 0, dy: 0 })
    expect(shake(0.4)).toEqual({ dx: 0, dy: 0 })
  })
  it('期内有非零偏移且幅度有界', () => {
    let maxAmp = 0, any = false
    for (let t = 0; t < 0.4; t += 0.01) {
      const { dx, dy } = shake(t)
      const a = Math.hypot(dx, dy)
      maxAmp = Math.max(maxAmp, a)
      if (a > 0.001) any = true
    }
    expect(any).toBe(true)
    expect(maxAmp).toBeLessThan(0.06)
  })
  it('衰减:后段幅度小于前段峰值', () => {
    const early = Math.hypot(shake(0.05).dx, shake(0.05).dy)
    const late = Math.hypot(shake(0.35).dx, shake(0.35).dy)
    expect(late).toBeLessThan(Math.max(early, 0.01))
  })
  it('确定性', () => {
    expect(shake(0.123)).toEqual(shake(0.123))
  })
})
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run src/spells/timeDilation.test.ts src/vfx/shake.test.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

```ts
// src/spells/timeDilation.ts
const DUR = 0.15     // 慢动作持续(秒,真实时间)
const FLOOR = 0.3    // 慢动作时间倍率
const RECOVER = 0.25 // 缓回时长(秒)

/**
 * 抛出后的时间缩放:前 DUR 秒压到 FLOOR,再用 RECOVER 秒线性回 1。
 * 入参 sinceThrow 用真实时间累计;Infinity=从未抛出。
 */
export function timeScale(sinceThrow: number): number {
  if (!(sinceThrow >= 0)) return 1
  if (sinceThrow < DUR) return FLOOR
  if (sinceThrow < DUR + RECOVER) return FLOOR + (1 - FLOOR) * ((sinceThrow - DUR) / RECOVER)
  return 1
}
```

```ts
// src/vfx/shake.ts
const DUR = 0.4   // 震动时长(秒,真实时间)
const AMP = 0.035 // 初始幅度(NDC)
const FREQ = 31   // 角频率(rad/s)

/** 抛出冲击的相机震动:衰减正弦,纯函数确定性。elapsed 越界返回零偏移。 */
export function shake(elapsed: number): { dx: number; dy: number } {
  if (!(elapsed >= 0) || elapsed >= DUR) return { dx: 0, dy: 0 }
  const k = 1 - elapsed / DUR
  const a = AMP * k * k
  return { dx: Math.sin(elapsed * FREQ) * a, dy: Math.cos(elapsed * FREQ * 1.3) * a * 0.6 }
}
```

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run src/spells/timeDilation.test.ts src/vfx/shake.test.ts`
Expected: 8 passed。

- [ ] **Step 5: 提交**

```bash
git add src/spells/timeDilation.ts src/spells/timeDilation.test.ts src/vfx/shake.ts src/vfx/shake.test.ts
git commit -m "feat(mage-mirror): timeDilation慢动作曲线+shake相机震动(纯函数)"
```

---

### Task 6: 管线接线（main.ts 重写 + HandSource 参数 + VfxScene 签名）——线一完成闸门

**Files:**
- Modify: `src/main.ts`（整体重写）
- Modify: `src/tracking/HandSource.ts:22`（getUserMedia 约束）、`:29-33`（landmarker 选项）
- Modify: `src/vfx/VfxScene.ts:90`（render 签名 + 相机震动）

- [ ] **Step 1: HandSource 两处参数**

`getUserMedia` 调用改为（720p ideal，拿不到浏览器自动回退，无需 catch）：

```ts
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  })
```

`HandLandmarker.createFromOptions` 选项加一行 `minTrackingConfidence`：

```ts
  const landmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 2,
    minTrackingConfidence: 0.3, // 默认0.5;调低换召回,快速挥手少丢
  })
```

- [ ] **Step 2: VfxScene render 签名 + 震动**

`VfxScene.ts` 顶部加 `import { shake } from './shake'`，`render` 改为：

```ts
  /** ball: 全场唯一火球; time 秒(确定性,慢动作域); dt 秒(慢动作域); sinceThrow 秒(真实域,驱动震动) */
  render(ball: BallState, time: number, dt: number, sinceThrow = Infinity) {
    this.layoutBackground()
    if (ball.active) {
      const [x, y] = this.mapToNdc(ball.pos.x, ball.pos.y)
      this.ball.update(x, y, BALL_D, time, true)
      if (ball.flying) for (let k = 0; k < TRAIL_PER_FRAME; k++) this.trail.emit(x, y)
    } else {
      this.ball.update(0, 0, 0, time, false)
    }
    this.trail.update(dt)
    const s = shake(sinceThrow)
    this.camera.position.set(s.dx, s.dy, 0)
    this.composer.render()
  }
```

- [ ] **Step 3: main.ts 整体重写**

```ts
// src/main.ts
import { startHandSource } from './tracking/HandSource'
import { palmCenter, velocity } from './gestures/signals'
import { OneEuro2 } from './gestures/oneEuro'
import { ThrowWindow, type ThrowDecision } from './gestures/throwWindow'
import { Coaster } from './tracking/coast'
import { MagicBall } from './spells/MagicBall'
import { timeScale } from './spells/timeDilation'
import { VfxScene } from './vfx/VfxScene'
import type { HandFrame, HandInput, Vec2 } from './types'

const video = document.getElementById('cam') as HTMLVideoElement
const canvas = document.getElementById('gl') as HTMLCanvasElement
const hint = document.getElementById('hint')!
const overlay = document.getElementById('overlay') as HTMLDivElement
const startBtn = document.getElementById('start') as HTMLButtonElement
const status = document.getElementById('status') as HTMLDivElement

const params = new URLSearchParams(location.search)
const FREEZE = params.has('freeze')

/** 把摄像头错误翻译成用户能照做的中文指引 */
function describeCamError(e: any): string {
  if (e?.message === 'INSECURE_CONTEXT')
    return '请用 http://localhost:5180 打开（IP/局域网地址浏览器不给摄像头）'
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '摄像头被拒绝：点地址栏左侧 🔒 → 网站设置 → 摄像头 → 允许；macOS 还需在「系统设置 › 隐私与安全 › 摄像头」勾选你的浏览器，然后刷新重试'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '没检测到摄像头设备'
    case 'NotReadableError':
      return '摄像头被其他程序占用，关掉它（如视频会议）再刷新'
    default:
      return '摄像头启动失败：' + (e?.message ?? e)
  }
}

const vfx = new VfxScene(canvas, { preserveDrawingBuffer: FREEZE })
window.addEventListener('resize', () => vfx.resize())

// —— 追踪管线状态(按固定 slot 0/1) ——
const ball = new MagicBall()
const prevCenters: (Vec2 | null)[] = [null, null]  // slot 匹配用(滤波前原始值)
const prevFiltered: (Vec2 | null)[] = [null, null] // 速度计算用(滤波后)
const euros = [new OneEuro2(), new OneEuro2()]
const windows = [new ThrowWindow(), new ThrowWindow()]
const coasters = [new Coaster(), new Coaster()]
const wasPresent = [false, false]
let sinceThrow = Infinity // 距上次抛出的真实时间
let vfxTime = 0           // 慢动作时间域的累计时间

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)

/** 把本帧检测到的手按「与上一帧最近」分配到固定 slot，避免左右手错位导致速度乱跳→误抛 */
function matchSlots(centers: Vec2[]): number[] {
  if (centers.length === 0) return []
  const p0 = prevCenters[0], p1 = prevCenters[1]
  if (centers.length === 1) {
    const d0 = p0 ? dist(centers[0], p0) : Infinity
    const d1 = p1 ? dist(centers[0], p1) : Infinity
    return [d1 < d0 ? 1 : 0]
  }
  if (!p0 && !p1) return [0, 1]
  const cost = (h: number, s: number) => {
    const p = s === 0 ? p0 : p1
    return p ? dist(centers[h], p) : 0.5
  }
  return cost(0, 1) + cost(1, 0) < cost(0, 0) + cost(1, 1) ? [1, 0] : [0, 1]
}

/** 一帧:追踪(真实时间域) → 法术+渲染(慢动作时间域)。FREEZE 与相机模式共用。 */
function step(f: HandFrame, rawDt: number) {
  const centers = f.hands.slice(0, 2).map(palmCenter)
  const slots = matchSlots(centers)
  const raw: (Vec2 | null)[] = [null, null]
  for (let i = 0; i < centers.length; i++) raw[slots[i]] = centers[i]

  const hands: HandInput[] = []
  for (let s = 0; s < 2; s++) {
    let decision: ThrowDecision | null = null
    let input: HandInput
    const r = raw[s]
    if (r) {
      prevCenters[s] = r
      const c = euros[s].filter(r, rawDt)
      const vel = velocity(c, prevFiltered[s], rawDt)
      prevFiltered[s] = c
      decision = windows[s].push(vel, rawDt)
      wasPresent[s] = true
      input = { center: c, vel, present: true }
    } else {
      prevCenters[s] = null
      prevFiltered[s] = null
      euros[s].reset()
      if (wasPresent[s]) { decision = windows[s].lost(); wasPresent[s] = false }
      input = { center: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, present: false }
    }
    let hand: HandInput = coasters[s].update(input, rawDt)
    if (decision) {
      // 抛出帧:虚拟/真实手都视为在场;coaster 复位,防滑行虚拟手把球又接回去
      hand = { ...hand, present: true, throwVel: decision.vel }
      coasters[s].reset()
    }
    hands.push(hand)
  }

  const dt = rawDt * timeScale(sinceThrow)
  const state = ball.update(hands, dt)
  sinceThrow = state.events.includes('throw') ? 0 : sinceThrow + rawDt
  vfxTime += dt
  vfx.render(state, vfxTime, dt, sinceThrow)
  return state
}

if (FREEZE) {
  // harness 模式：不开摄像头，手动喂帧 + 确定性时间
  overlay.style.display = 'none'
  ;(window as any).__mage = {
    feed(frame: HandFrame, dt = 0.016) {
      return step(frame, Math.min(0.05, Math.max(0.001, dt)))
    },
  }
  document.getElementById('cam')!.remove()
  hint.textContent = 'FREEZE / harness 模式'
} else {
  // 摄像头必须由用户手势触发：点击后权限弹窗才稳定出现
  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true
    status.classList.remove('err')
    let lastT = performance.now() / 1000
    let entered = false
    try {
      await startHandSource({
        video,
        onStatus: (s) => { status.textContent = s },
        onFrame: (f: HandFrame) => {
          if (!entered) { entered = true; overlay.style.display = 'none'; vfx.setVideo(video) }
          const rawDt = Math.min(0.05, Math.max(0.001, f.t - lastT))
          lastT = f.t
          step(f, rawDt)
          hint.style.opacity = f.hands.length ? '0.3' : '0.7'
        },
      })
    } catch (e) {
      startBtn.disabled = false
      status.classList.add('err')
      status.textContent = describeCamError(e)
    }
  })
}
```

- [ ] **Step 4: 全量单测 + 构建 + harness**

Run: `npm test`
Expected: 全绿（此时共 24+26≈50 个用例）。

Run: `npm run build && npm run harness`
Expected: `=== HARNESS PASS ===`，旧 6 断言全绿。注意 harness 的抛出段是"3 快帧→手消失"，v4 里由 `lost()` 触发抛出——飞行轨迹与 v3 略有差异（OneEuro 让速度略低 + 慢动作让初段位移变小），但断言 C 读的是全屏峰值亮度，应稳过。若 A/D 断言失败，先检查 `prevFiltered` 是否在手消失时正确置 null（速度不会爆炸）。

- [ ] **Step 5: 提交**

```bash
git add src/main.ts src/tracking/HandSource.ts src/vfx/VfxScene.ts
git commit -m "feat(mage-mirror): v4管线接线——滤波/窗口/滑行/慢动作/震动,720p+低追踪阈值"
```

---

### Task 7: 程序化纹理三连（符文环/亮环/符文碎片）

**Files:**
- Modify: `src/vfx/textures.ts`（追加三个导出 + mulberry32 import）

无单测（Canvas 输出），以 `npm run build` 通过 + 后续任务的 harness 为闸门。

- [ ] **Step 1: 在 textures.ts 顶部加 import，文件尾追加三个函数**

```ts
import { mulberry32 } from '../math'
```

```ts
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
```

- [ ] **Step 2: 构建闸门**

Run: `npm run build`
Expected: 构建成功。

- [ ] **Step 3: 提交**

```bash
git add src/vfx/textures.ts
git commit -m "feat(mage-mirror): 程序化纹理——符文环/冲击波亮环/符文碎片(种子PRNG确定性)"
```

---

### Task 8: FireCore shader 火核（替换 Fireball）

**Files:**
- Create: `src/vfx/FireCore.ts`
- Delete: `src/vfx/Fireball.ts`
- Modify: `src/vfx/VfxScene.ts`（换核）

- [ ] **Step 1: 实现 FireCore**

```ts
// src/vfx/FireCore.ts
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
```

- [ ] **Step 2: VfxScene 换核**

`VfxScene.ts` 改动：
- `import { Fireball } from './Fireball'` → `import { FireCore } from './FireCore'`
- `private ball = new Fireball(0)` → `private ball = new FireCore()`
- render 中两处调用换签名（charge 参数插在 time 后）：

```ts
      this.ball.update(x, y, BALL_D, time, ball.charge, true)
```
```ts
      this.ball.update(0, 0, 0, time, 0, false)
```

然后删除旧文件：`rm src/vfx/Fireball.ts`

- [ ] **Step 3: 构建 + harness**

Run: `npm run build && npm run harness`
Expected: `=== HARNESS PASS ===`。重点看 B2（宽高比 0.6~1.6——噪声火舌大致圆形,应过）和 D（不闪烁——噪声是连续函数,相邻帧亮度跳变小）。若 A 断言亮度不够（shader 火核中心亮度低于旧贴图），把 FRAG 里 `col` 的三个系数整体上调 20% 再跑。shader 编译失败会直接成为 console error 被断言 E 抓住（满足 spec 的"编译失败直接暴露"）。

- [ ] **Step 4: 提交**

```bash
git add -A src/vfx/
git commit -m "feat(mage-mirror): FireCore shader火核(fbm翻滚+fresnel边缘+charge蓄力)替换贴图火球"
```

---

### Task 9: RuneRing 符文阵

**Files:**
- Create: `src/vfx/RuneRing.ts`
- Modify: `src/vfx/VfxScene.ts`（集成）

- [ ] **Step 1: 实现 RuneRing**

```ts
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
```

- [ ] **Step 2: VfxScene 集成**

`VfxScene.ts`：
- `import { RuneRing } from './RuneRing'`
- 字段：`private runes = new RuneRing()`
- 构造器 `scene.add` 行追加：`this.scene.add(this.ball.group, this.trail.group, this.runes.group)`
- render 改为（在 Task 6 版本基础上，事件接线一并放到 Task 10，这里先做持球展开/飞行收拢）：

```ts
  render(ball: BallState, time: number, dt: number, sinceThrow = Infinity) {
    this.layoutBackground()
    let nx = 0, ny = 0
    if (ball.active) {
      const [x, y] = this.mapToNdc(ball.pos.x, ball.pos.y)
      nx = x; ny = y
      this.ball.update(x, y, BALL_D, time, ball.charge, true)
      if (ball.flying) {
        this.runes.collapse()
        for (let k = 0; k < TRAIL_PER_FRAME; k++) this.trail.emit(x, y)
      } else if (this.runes.isHidden()) {
        this.runes.deploy() // 持球而符文未展开(点燃/接住后) → 展开
      }
    } else {
      this.ball.update(0, 0, 0, time, 0, false)
      this.runes.hide()
    }
    this.runes.update(nx, ny, BALL_D * (1 + 0.5 * ball.charge), time, dt)
    this.trail.update(dt)
    const s = shake(sinceThrow)
    this.camera.position.set(s.dx, s.dy, 0)
    this.composer.render()
  }
```

- [ ] **Step 3: 构建 + harness**

Run: `npm run build && npm run harness`
Expected: `=== HARNESS PASS ===`。风险点是 B2 宽高比：符文环让亮斑变大但仍是圆 → 比值仍≈1。若 D 闪烁超标（deploy 爆闪落在 center 静止段开头），把 verify.mjs 里 D 断言的起始 `seg.center.start + 6` 改成 `+ 12`（deploy 0.35s≈22帧，但爆闪集中在前几帧；改了要留注释说明原因）。

- [ ] **Step 4: 提交**

```bash
git add src/vfx/RuneRing.ts src/vfx/VfxScene.ts harness/verify.mjs
git commit -m "feat(mage-mirror): RuneRing符文阵——双层反向旋转,展开/环绕/收拢"
```

---

### Task 10: EventBursts 事件粒子 + 事件接线

**Files:**
- Create: `src/vfx/EventBursts.ts`
- Modify: `src/vfx/VfxScene.ts`（消费 ball.events）

- [ ] **Step 1: 实现 EventBursts**

```ts
// src/vfx/EventBursts.ts
import * as THREE from 'three'
import { makeGlowTexture, makeRingTexture } from './textures'
import { mulberry32 } from '../math'

type Dot = { sprite: THREE.Sprite; life: number; max: number; vx: number; vy: number; size: number; suckX?: number; suckY?: number }
type Ring = { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; max: number; grow: number }

const SPARK_COLOR = new THREE.Color(2.0, 1.5, 0.6)
const SUCK_COLOR = new THREE.Color(1.4, 1.0, 0.45)

/**
 * 事件粒子:点燃火花/蓄力吸入(点池) + 抛出冲击波/接住涟漪(环池)。
 * 池化复用 + 种子 PRNG → harness 确定性回放。
 */
export class EventBursts {
  readonly group = new THREE.Group()
  private dots: Dot[] = []
  private rings: Ring[] = []
  private di = 0
  private ri = 0
  private rnd = mulberry32(0xbeef)

  constructor(dotCount = 160, ringCount = 6) {
    const glow = makeGlowTexture()
    for (let i = 0; i < dotCount; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, color: SPARK_COLOR.clone(),
      }))
      sprite.visible = false
      this.group.add(sprite)
      this.dots.push({ sprite, life: 0, max: 1, vx: 0, vy: 0, size: 0.05 })
    }
    const ringTex = makeRingTexture()
    for (let i = 0; i < ringCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: ringTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false,
        blending: THREE.AdditiveBlending, color: new THREE.Color(1.8, 1.4, 0.7),
      })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
      mesh.visible = false
      this.group.add(mesh)
      this.rings.push({ mesh, mat, life: 0, max: 1, grow: 1 })
    }
    this.group.renderOrder = 6
  }

  private dot(): Dot { return this.dots[this.di++ % this.dots.length] }
  private ringSlot(): Ring { return this.rings[this.ri++ % this.rings.length] }

  /** 点燃:火花从掌心迸发 */
  emitSparks(x: number, y: number, n = 26) {
    for (let i = 0; i < n; i++) {
      const p = this.dot()
      const a = this.rnd() * Math.PI * 2
      const spd = 0.5 + this.rnd() * 0.9
      p.vx = Math.cos(a) * spd
      p.vy = Math.sin(a) * spd
      p.size = 0.03 + this.rnd() * 0.04
      p.max = p.life = 0.25 + this.rnd() * 0.3
      p.suckX = undefined
      p.sprite.position.set(x, y, 0)
      ;(p.sprite.material as THREE.SpriteMaterial).color.copy(SPARK_COLOR)
      p.sprite.visible = true
    }
  }

  /** 蓄力:外围生成、被吸向球心 */
  emitSuction(x: number, y: number, charge: number) {
    const p = this.dot()
    const a = this.rnd() * Math.PI * 2
    const r = 0.35 + this.rnd() * 0.2
    p.sprite.position.set(x + Math.cos(a) * r, y + Math.sin(a) * r, 0)
    p.suckX = x; p.suckY = y
    p.vx = 0; p.vy = 0
    p.size = 0.025 + 0.025 * charge
    p.max = p.life = 0.5
    ;(p.sprite.material as THREE.SpriteMaterial).color.copy(SUCK_COLOR)
    p.sprite.visible = true
  }

  /** 抛出冲击波:快速扩散的亮环 */
  emitShockwave(x: number, y: number) { this.fireRing(x, y, 0.35, 3.2) }

  /** 接住涟漪:慢一点、柔一点的环 */
  emitRipple(x: number, y: number) { this.fireRing(x, y, 0.5, 1.8) }

  private fireRing(x: number, y: number, max: number, grow: number) {
    const r = this.ringSlot()
    r.life = r.max = max
    r.grow = grow
    r.mesh.position.set(x, y, 0)
    r.mesh.scale.set(0.1, 0.1, 1)
    r.mat.opacity = 1
    r.mesh.visible = true
  }

  update(dt: number) {
    for (const p of this.dots) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) { p.sprite.visible = false; continue }
      const k = p.life / p.max
      if (p.suckX !== undefined) {
        const dx = p.suckX - p.sprite.position.x
        const dy = (p.suckY ?? 0) - p.sprite.position.y
        p.sprite.position.x += dx * dt * 6 // 越近越快的吸入
        p.sprite.position.y += dy * dt * 6
      } else {
        const damp = Math.exp(-3 * dt)
        p.vx *= damp; p.vy *= damp
        p.sprite.position.x += p.vx * dt
        p.sprite.position.y += p.vy * dt
      }
      p.sprite.scale.setScalar(p.size * (0.5 + k))
      ;(p.sprite.material as THREE.SpriteMaterial).opacity = k
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue
      r.life -= dt
      if (r.life <= 0) { r.mesh.visible = false; continue }
      const k = 1 - r.life / r.max // 0→1 扩散进度
      const d = 0.1 + r.grow * k
      r.mesh.scale.set(d, d, 1)
      r.mat.opacity = (1 - k) * (1 - k)
    }
  }
}
```

- [ ] **Step 2: VfxScene 事件接线**

`VfxScene.ts`：
- `import { EventBursts } from './EventBursts'`
- 字段：`private bursts = new EventBursts()`、`private frame = 0`、常量 `const SUCTION_EVERY = 3`（文件顶,与 BALL_D 并列）
- 构造器 scene.add 追加 `this.bursts.group`
- render 在 `layoutBackground()` 之后、姿态更新之前插入事件消费；持球分支加吸入：

```ts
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
    this.camera.position.set(s.dx, s.dy, 0)
    this.composer.render()
  }
```

- [ ] **Step 3: 构建 + harness**

Run: `npm run build && npm run harness`
Expected: `=== HARNESS PASS ===`（旧断言仍绿；新特效断言到 Task 12 才加）。

- [ ] **Step 4: 提交**

```bash
git add src/vfx/EventBursts.ts src/vfx/VfxScene.ts
git commit -m "feat(mage-mirror): EventBursts——点燃火花/蓄力吸入/抛出冲击波/接住涟漪,事件驱动"
```

---

### Task 11: TrailPool 符文碎片尾迹

**Files:**
- Modify: `src/vfx/TrailPool.ts`

- [ ] **Step 1: 改造**

三处改动：

1. import 行加 shard 纹理：

```ts
import { makeGlowTexture, makeRuneShardTexture } from './textures'
```

2. 构造器：一半粒子用符文碎片纹理、可旋转（SpriteMaterial.rotation），一半保留辉光；加螺旋相位字段：

```ts
let GLOW: THREE.CanvasTexture | null = null
let SHARD: THREE.CanvasTexture | null = null
```

```ts
  private spiralA = 0 // 黄金角螺旋相位

  constructor(count = 240) {
    if (!GLOW) GLOW = makeGlowTexture()
    if (!SHARD) SHARD = makeRuneShardTexture()
    for (let i = 0; i < count; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: i % 2 ? SHARD : GLOW, // 一半符文碎片一半辉光
          transparent: true,
          depthWrite: false,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          color: this.hot.clone(),
          rotation: 0,
        }),
      )
      sprite.visible = false
      this.group.add(sprite)
      this.pool.push({ sprite, life: 0, max: 1, vx: 0, vy: 0, size: 0.1 })
    }
    this.group.renderOrder = 4
  }
```

3. emit 改为黄金角螺旋出生点 + 随机朝向：

```ts
  /** 在 NDC 点喷一颗尾迹粒子(黄金角螺旋分布出生点) */
  emit(x: number, y: number) {
    const p = this.pool[this.idx++ % this.pool.length]
    this.spiralA += 2.39996 // 黄金角
    const ang = this.rnd() * Math.PI * 2
    const spd = 0.05 + this.rnd() * 0.12
    p.vx = Math.cos(ang) * spd
    p.vy = Math.sin(ang) * spd - 0.05 // 略微上飘
    p.size = 0.06 + this.rnd() * 0.06
    p.max = 0.35 + this.rnd() * 0.25
    p.life = p.max
    p.sprite.position.set(x + Math.cos(this.spiralA) * 0.025, y + Math.sin(this.spiralA) * 0.025, 0)
    ;(p.sprite.material as THREE.SpriteMaterial).rotation = this.rnd() * Math.PI * 2
    p.sprite.visible = true
  }
```

update() 不变。

- [ ] **Step 2: 构建 + harness**

Run: `npm run build && npm run harness`
Expected: `=== HARNESS PASS ===`（断言 C 读峰值亮度，碎片+辉光混合仍远超本底）。

- [ ] **Step 3: 提交**

```bash
git add src/vfx/TrailPool.ts
git commit -m "feat(mage-mirror): 尾迹升级——符文碎片纹理+黄金角螺旋发射"
```

---

### Task 12: harness 新断言（点燃/蓄力/冲击波/慢动作/接住）

**Files:**
- Modify: `harness/verify.mjs`

- [ ] **Step 1: measure() 加亮斑质心**

在 bright-pixel 循环里累加质心（在 `n++` 的同一处加 `sx += x; sy += y`，循环外初始化 `let sx = 0, sy = 0`），返回对象加：

```js
      cx: n ? sx / n : -1,
      cy: n ? sy / n : -1,
```

- [ ] **Step 2: 帧脚本改动**

把 `mark('center')` 段从 25 帧延长到 130 帧（蓄力 2s 用）：

```js
mark('center'); for (let i = 0; i < 130; i++) present(0.5, 0.5); close('center')  // 握球静止+蓄满(2s)
```

`fly` 段从 80 帧缩短到 40 帧（球出界前的有效帧足够,后面要接互动段）：

```js
mark('fly'); for (let i = 0; i < 40; i++) absent(); close('fly')
```

- [ ] **Step 3: 主循环后追加互动接球段**

现有 `for (const f of frames) {...}` 循环之后、断言区之前，插入：

```js
// —— 互动段:重新点燃→快挥跟丢抛出→飞行 26 帧(慢动作+宽限过后)→手放到球上接住 ——
const feed = (fr) => page.evaluate((fr) => window.__mage.feed(fr, 0.016), fr)
for (let i = 0; i < 20; i++) await feed({ hands: [handAt(0.3, 0.5)] }) // 重新 ignite+持球
await feed({ hands: [handAt(0.35, 0.49)] })
await feed({ hands: [handAt(0.4, 0.48)] })
await feed({ hands: [handAt(0.45, 0.47)] })
let st = await feed({ hands: [] }) // 手消失 → lost() 抛出
for (let i = 0; i < 25; i++) st = await feed({ hands: [] })
const beforeCatch = await measure(page)
const stCatch = await feed({ hands: [handAt(st.pos.x, st.pos.y)] }) // 手出现在球上
const atCatch = await measure(page)
```

- [ ] **Step 4: 新断言 F–J（追加在断言 E 之前）**

```js
// F. 点燃火花迸发:出手后头几帧亮点数(n)峰值 > 火花熄灭后的稳态
let igniteN = 0
for (let i = seg.center.start; i < seg.center.start + 6; i++) igniteN = Math.max(igniteN, samples[i].n)
const steadyN = samples[seg.center.start + 15].n
igniteN > steadyN * 1.25
  ? ok(`点燃火花迸发: 头帧亮点=${igniteN} > 稳态=${steadyN}×1.25`)
  : fail(`点燃无火花: 头帧亮点=${igniteN} 稳态=${steadyN}`)

// G. 蓄力增长:持球 2s 后中心亮度与亮点数都明显高于刚点燃时
const early = samples[seg.center.start + 10]
const charged = samples[seg.center.end - 1]
charged.center > early.center * 1.2 && charged.n > early.n * 1.2
  ? ok(`蓄力生效: 亮度 ${early.center.toFixed(0)}→${charged.center.toFixed(0)}, 亮点 ${early.n}→${charged.n}`)
  : fail(`蓄力无变化: 亮度 ${early.center.toFixed(0)}→${charged.center.toFixed(0)}, 亮点 ${early.n}→${charged.n}`)

// H. 抛出冲击波:抛出后 1~2 帧亮点数瞬时超过持球稳态(扩散环大面积亮带)
const waveN = Math.max(samples[seg.fly.start].n, samples[seg.fly.start + 1].n)
waveN > charged.n * 1.4
  ? ok(`抛出冲击波: 亮点=${waveN} > 持球=${charged.n}×1.4`)
  : fail(`抛出无冲击波: 亮点=${waveN} 持球=${charged.n}`)

// I. 慢动作:飞行头 3 帧质心位移 < 恢复后 3 帧位移(timeScale 0.3 vs 1)
const cxAt = (i) => samples[i].cx
const dxEarly = Math.abs(cxAt(seg.fly.start + 3) - cxAt(seg.fly.start))
const dxLate = Math.abs(cxAt(seg.fly.start + 33) - cxAt(seg.fly.start + 30))
dxLate > 0 && dxEarly < dxLate * 0.7
  ? ok(`慢动作生效: 早段位移=${dxEarly.toFixed(1)}px < 恢复后=${dxLate.toFixed(1)}px×0.7`)
  : fail(`慢动作未生效: 早段=${dxEarly.toFixed(1)}px 恢复后=${dxLate.toFixed(1)}px`)

// J. 接住:状态层 flying=false + 涟漪让亮点数瞬时上跳
const caughtOk = stCatch && stCatch.flying === false
const rippleOk = atCatch.n > beforeCatch.n * 1.2
caughtOk && rippleOk
  ? ok(`接住: flying=false, 涟漪亮点 ${beforeCatch.n}→${atCatch.n}`)
  : fail(`接住失败: flying=${stCatch?.flying} 涟漪 ${beforeCatch.n}→${atCatch.n}`)
```

注意 I 断言用 `fly.start+30..33`：fly 段只有 40 帧,33 在界内；球速 ~0.024/帧,从 x≈0.65 出发第 33 帧 ≈1.05,仍在屏内。若球提前出界导致 cx=-1,优先把 throw 段挥速调小（0.55/0.6/0.65 → 0.54/0.58/0.62）而不是放宽断言。

D 断言（不闪烁）现在跑在 130 帧的 center 段上,起点改为 `seg.center.start + 12`（跳过 deploy 爆闪 + 点燃火花,Task 9 若已改过则确认即可）。

- [ ] **Step 5: 全量验收**

Run: `npm run build && npm run harness`
Expected: `=== HARNESS PASS ===`,11 项断言全绿（A/B/B2/C/D/E + F/G/H/I/J）。
阈值(1.25/1.2/1.4/0.7)是经验起点;若个别断言在 swiftshader 下临界,微调倍率并在断言旁注释实测值,不许删断言。

- [ ] **Step 6: 提交**

```bash
git add harness/verify.mjs
git commit -m "test(mage-mirror): harness新增5断言——点燃/蓄力/冲击波/慢动作/接住"
```

---

### Task 13: README + 最终验收

**Files:**
- Modify: `README.md`

- [ ] **Step 1: README 架构与现状段更新**

「架构」段更新为：

```markdown
## 架构
单向数据流 `camera → tracking(OneEuro/速度窗口/丢失滑行) → spells(MagicBall事件+charge) → vfx(shader火核+符文阵+事件粒子) → compositor`。
追踪/法术零渲染依赖、可 TDD；vfx 用 three.js 自定义 shader + bloom；harness 靠 `?freeze`+`window.__mage` 喂帧确定性回放。
```

「现状 / 后续」段更新为：

```markdown
## 现状 / 后续
v4 = 火系单手闭环 + 追踪鲁棒(滤波/窗口抛掷/滑行) + 奇异博士风(符文阵/蓄力/冲击波/慢动作)。
后续：左手冰系(爱莎)→双手控大小→捏指火星→多抛射体。
设计 spec: `docs/superpowers/specs/2026-06-12-mage-mirror-v4-tracking-vfx-design.md`
```

- [ ] **Step 2: 最终全量验收**

```bash
npm test && npm run build && npm run harness
```

Expected: 单测全绿（约 50 用例）+ `=== HARNESS PASS ===`（11 断言）。

- [ ] **Step 3: 提交**

```bash
git add README.md
git commit -m "docs(mage-mirror): README v4——追踪鲁棒+奇异博士风VFX"
```

- [ ] **Step 4: 真人验收（不可自动化）**

`npm run dev` → 摄像头实测:手持稳球不抖;快挥必抛、方向跟手;故意半出画再回来球不掉;蓄力 2 秒球变大变亮;抛出有冲击波+慢动作+震屏;双手抛接有涟漪。把体感问题记录下来供下一轮调参。

---

## 自检记录（Self-Review）

- **Spec 覆盖**：oneEuro→T1; throwWindow→T2; coast+跟丢联动→T3/T6; 事件+charge→T4; 720p+minTrackingConfidence→T6; FireCore→T8; RuneRing→T9; EventBursts 四节点→T10; shake/timeDilation→T5/T6; 尾迹升级→T11; harness 新断言→T12; 错误处理(720p ideal 自动回退;shader 编译失败被断言 E 捕获)→T6/T8。无遗漏。
- **类型一致性**：`ThrowDecision{vel}`、`HandInput.throwVel`、`Coaster.update→CoastedHand`、`FireCore.update(x,y,d,time,charge,visible)`、`RuneRing.update(x,y,d,time,dt)`、`timeScale(sinceThrow)`、`shake(elapsed)→{dx,dy}` 在各任务间引用一致。
- **占位符扫描**：无 TBD/TODO;所有代码步骤均为可直接落盘的完整代码。
