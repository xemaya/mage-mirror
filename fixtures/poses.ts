// fixtures/poses.ts —— 归一化图像坐标(x右,y下)，手在画面中央、指尖朝上(y小)
import type { Landmark } from '../src/types'

const P = (x: number, y: number, z = 0): Landmark => ({ x, y, z })

// 张开手掌：四指伸直(指尖 y 远小于 MCP)，拇指外展
export const OPEN_PALM: Landmark[] = [
  P(0.50, 0.80),                 // 0 wrist
  P(0.40, 0.74), P(0.36, 0.68), P(0.34, 0.62), P(0.32, 0.56),         // thumb 1-4
  P(0.46, 0.62), P(0.45, 0.52), P(0.44, 0.44), P(0.43, 0.36),         // index mcp,pip,dip,tip
  P(0.50, 0.60), P(0.50, 0.50), P(0.50, 0.42), P(0.50, 0.34),         // middle
  P(0.54, 0.62), P(0.55, 0.52), P(0.56, 0.45), P(0.57, 0.38),         // ring
  P(0.58, 0.64), P(0.59, 0.56), P(0.60, 0.50), P(0.61, 0.44),         // pinky
]

// 握拳：四指弯曲(指尖 y 接近/大于 PIP，靠近掌心)
// 拇指压在食指上方，指尖(0.54,0.72) 与食指尖(0.47,0.68)距离=0.081>0.06，不触发 PINCH
export const FIST: Landmark[] = [
  P(0.50, 0.80),                 // wrist
  P(0.42, 0.74), P(0.40, 0.70), P(0.46, 0.68), P(0.54, 0.72),         // thumb: tip far from index tip
  P(0.46, 0.66), P(0.46, 0.60), P(0.47, 0.64), P(0.47, 0.68),         // index: tip(0.68) 比 pip(0.60) 更靠腕
  P(0.50, 0.66), P(0.50, 0.60), P(0.50, 0.64), P(0.50, 0.68),         // middle
  P(0.54, 0.66), P(0.54, 0.60), P(0.53, 0.64), P(0.53, 0.68),         // ring
  P(0.58, 0.66), P(0.58, 0.61), P(0.57, 0.64), P(0.57, 0.68),         // pinky
]

// 指向：仅食指伸直，其余弯
export const POINT: Landmark[] = FIST.map((p) => ({ ...p }))
;[ [5,0.46,0.60],[6,0.45,0.50],[7,0.44,0.42],[8,0.43,0.34] ].forEach(([i,x,y]) => { POINT[i as number] = P(x as number, y as number) })

// 捏合：拇指尖(4)与食指尖(8)贴近，其余手指弯曲（基于 FIST）
// 拇指和食指尖均移到掌心前方靠近处
export const PINCH: Landmark[] = FIST.map((p) => ({ ...p }))
PINCH[4] = P(0.46, 0.68); PINCH[8] = P(0.47, 0.68)
