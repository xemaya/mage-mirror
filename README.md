# Mage Mirror（魔法镜）

AR 魔法镜：摄像头里看见自己，手上燃起火焰、握拳聚成火球、甩手掷出。

## 跑
- `npm install`
- `npm run dev` → http://localhost:5180 （允许摄像头）
- 手出现即点燃（符文阵展开）· 持球 2 秒蓄力变大变亮 · 快速挥手抛出（冲击波+慢动作）· 另一只手接住（涟漪）

## 测试
- `npm test` —— 纯逻辑单测（手势/信号/物理/状态机）
- `npm run build && npm run harness` —— 确定性视觉质检（ship 闸门，截帧断言火焰出现/锚定/不闪/掷出/点燃/蓄力/冲击波/慢动作/接住）

## 架构
单向数据流 `camera → tracking(OneEuro/速度窗口/丢失滑行) → spells(MagicBall事件+charge) → vfx(shader火核+符文阵+事件粒子) → compositor`。
追踪/法术零渲染依赖、可 TDD；vfx 用 three.js 自定义 shader + bloom；harness 靠 `?freeze`+`window.__mage` 喂帧确定性回放。

## 现状 / 后续
v4 = 火系单手闭环 + 追踪鲁棒(滤波/窗口抛掷/滑行) + 奇异博士风(符文阵/蓄力/冲击波/慢动作)。
后续：左手冰系(爱莎)→双手控大小→捏指火星→多抛射体。
设计 spec: `docs/superpowers/specs/2026-06-12-mage-mirror-v4-tracking-vfx-design.md`
