# Mage Mirror v4 设计：追踪稳定性 + 奇异博士风 VFX

日期：2026-06-12 · 状态：已与用户确认方向与设计

## 背景与问题

v3 现状：检测到手 → 球自动吸附掌心 → 单帧瞬时速度超阈值(0.9)抛出。`gestures/classify.ts` 存在但主循环未接入（本版本继续不接，用户确认不需要手势语义层）。

用户反馈三个问题，根因定位：

1. **手丢失球消失/掉落**——MediaPipe 在运动模糊/光线差/手在边缘时丢检；现有代码在持球手丢失时让球以零速度进入飞行态直接坠落。
2. **甩几下抛不出**——抛出判定依赖单帧瞬时速度，采样未必踩中峰值；挥太快反而跟丢、速度归零。
3. **出射方向/力度不准**——单帧速度噪声大。

## 用户决策（问答确认）

- 问题范围：手检测丢失 + 抛掷触发不灵 + 速度估计不准（不做手势语义）
- 视觉风格：**奇异博士风**——旋转符文阵 + 魔法光环
- wow 节点：点燃、蓄力、抛出、接住 **四个全做**
- 音效：不要，纯视觉
- 目标设备：Mac，性能不设限（不做降级路径）

## 数据流

```
camera(720p) → HandLandmarker → slot匹配 → OneEuro滤波 → 速度窗口 → 丢失滑行
            → MagicBall(状态+事件+charge) → VfxScene(事件驱动特效) → compositor
```

保持单向数据流；所有新增追踪/法术模块为纯逻辑、零渲染依赖、先测试后实现。

## 线一：追踪稳定性

### gestures/oneEuro.ts
One-Euro 滤波器（标准实现：低通 + 速度自适应截止频率）。掌心坐标按 slot 各一套滤波器。持稳时强平滑，快动时弱平滑。参数 `minCutoff`/`beta` 常量集中可调。

### gestures/throwWindow.ts
150ms 速度环形缓冲（按 slot）。

- **触发条件**：窗口峰值速度 > `THROW_SPEED` 且（当前速度自峰值回落 ≥30% **或** 手丢失）。
- **出射速度**：峰值附近 3 帧速度的平均方向 × 峰值大小 × `VEL_SCALE`。
- 触发后清空该 slot 窗口（防重复触发）。

### tracking/coast.ts
手丢失后 ≤0.3s 用最后速度衰减外推"虚拟手"（present 保持 true，标记 synthetic）。超时则真正报告丢失。

**联动语义**：丢失瞬间若该 slot 窗口峰值已超抛出阈值 → 视为"挥太快跟丢" → 以峰值速度抛出（替代 v3 的零速坠落）。

### 参数调整
- `getUserMedia`：`width/height ideal 1280×720`，拿不到回退默认，不报错。
- `HandLandmarker`：`minTrackingConfidence: 0.3`（换召回）。

## 线二：MagicBall 改动

`update()` 返回值扩展：

```ts
type BallState = {
  active: boolean; pos: Vec2; flying: boolean
  charge: number                      // 持球时长映射 0~1
  events: ('ignite'|'throw'|'catch')[] // 当帧事件
}
```

- 状态机持球/飞行/接住逻辑不变；抛出判定改为消费 throwWindow 结果。
- `charge`：持球时间线性映射（约 2s 满），抛出后清零，影响球径 ×(1+0.5·charge) 与亮度。
- 现有 7 个 MagicBall 单测保持通过。

## 线三：VFX（奇异博士风）

| 模块 | 内容 |
|---|---|
| `vfx/FireCore.ts` | 替换 Fireball：自定义 shader，fbm 噪声翻滚火焰核 + fresnel 边缘光，HDR 色喂 bloom；uniform: `uTime`(确定性), `uCharge` |
| `vfx/RuneRing.ts` | 双层反向旋转符文环；纹理 Canvas+种子 PRNG 程序化生成（环排笔画符号，无字体文件）；姿态：展开(点燃)/环绕(持球)/收拢爆闪(接住) |
| `vfx/EventBursts.ts` | 池化事件粒子（TrailPool 配方+种子 PRNG）：点燃火花迸发、蓄力螺旋吸入粒子、抛出冲击波扩散环、接住光环涟漪 |
| `vfx/shake.ts` | 纯函数 `shake(elapsed) → {dx,dy}` 衰减震动，抛出时叠加正交相机偏移 |
| `spells/timeDilation.ts` | 纯函数：抛出后 0.15s timeScale 0.3 缓回 1；主循环以此缩放传给物理与 vfx 的 dt |
| TrailPool 升级 | 飞行尾迹粒子换小符文碎片纹理 + 螺旋偏移发射 |

慢动作期间冲击波扩散 + 球缓慢脱手 = 抛出 wow 的核心一击。

## 测试与 ship 闸门

**单测（vitest，纯逻辑）**：oneEuro（噪声收敛/快动跟随）、throwWindow（峰值+回落触发/丢手触发/静止不误触/触发后清窗）、coast（外推/超时失效/丢失抛出联动）、timeDilation（曲线形状）、MagicBall（事件：ignite 一次/throw 带峰值速度/catch；charge 增长清零）。

**harness 新增断言**（freeze+喂帧+截图，全部确定性）：
1. 点燃帧掌心区亮度突增（vs 前一帧）
2. 持球 2s 后球面积/亮度 > 初始（蓄力生效）
3. 抛出后首帧出现环形亮带（冲击波）且球位移 < 常速预期（慢动作生效）
4. 接住帧接球手区域亮度脉冲
5. 现有 6 项断言保持绿

**错误处理**：720p 失败回退默认分辨率；shader 编译失败 console.error 直接暴露（Mac 单一目标，不做降级——YAGNI）。

## 实施顺序

1. **线一追踪先行**（体验地基，纯逻辑见效快）：oneEuro → throwWindow → coast → MagicBall 接线 → 调参
2. **线二递进**：FireCore → RuneRing → EventBursts → timeDilation+shake → 尾迹升级
3. 每步单测过 + harness 过闸再进下一步。

## 非目标

- 手势语义（张掌/握拳/捏指）接入——classify.ts 保留待后续法术系统
- 音效、移动端适配、低端机降级、PoseLandmarker 手腕兜底（1A 验证不足时再升级）
