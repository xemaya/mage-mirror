import type { Landmark, Pose } from '../types'
import { LM } from '../types'

const d = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y)

/** 指尖比 PIP 更远离腕 = 伸直 */
function extended(lm: Landmark[], tip: number, pip: number): boolean {
  const w = lm[LM.WRIST]
  return d(lm[tip], w) > d(lm[pip], w) * 1.05
}

export function classify(lm: Landmark[]): Pose {
  if (!lm || lm.length < 21) return 'NONE'
  const index = extended(lm, LM.INDEX_TIP, LM.INDEX_PIP)
  const middle = extended(lm, LM.MIDDLE_TIP, LM.MIDDLE_PIP)
  const ring = extended(lm, LM.RING_TIP, LM.RING_PIP)
  const pinky = extended(lm, LM.PINKY_TIP, LM.PINKY_PIP)
  const fingers = [index, middle, ring, pinky]
  const up = fingers.filter(Boolean).length

  const pinch = d(lm[LM.THUMB_TIP], lm[LM.INDEX_TIP]) < 0.06
  if (pinch && !middle && !ring) return 'PINCH'
  if (up === 4) return 'OPEN_PALM'
  if (up === 0) return 'FIST'
  if (index && !middle && !ring && !pinky) return 'POINT'
  return 'NONE'
}
