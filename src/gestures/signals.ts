import type { Landmark, Vec2 } from '../types'
import { LM } from '../types'

export function palmCenter(lm: Landmark[]): Vec2 {
  const ids = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP]
  let x = 0, y = 0
  for (const i of ids) { x += lm[i].x; y += lm[i].y }
  return { x: x / ids.length, y: y / ids.length }
}

export const palmHeight = (c: Vec2) => 1 - c.y

export function velocity(cur: Vec2, prev: Vec2 | null, dt: number): Vec2 {
  if (!prev || dt <= 0) return { x: 0, y: 0 }
  return { x: (cur.x - prev.x) / dt, y: (cur.y - prev.y) / dt }
}
