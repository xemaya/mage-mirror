export type Vec2 = { x: number; y: number }
export type Landmark = { x: number; y: number; z: number }

/** 一帧的所有手；hands[i] 为某只手的 21 个归一化关键点 */
export type HandFrame = { hands: Landmark[][]; t: number }

export type Pose = 'OPEN_PALM' | 'FIST' | 'PINCH' | 'POINT' | 'SPREAD' | 'NONE'

export type GestureState = {
  pose: Pose
  /** 掌心，归一化图像坐标 (x右,y下) */
  palmCenter: Vec2
  /** 掌高：1 - palmCenter.y，越大=手举得越高 */
  palmHeight: number
  /** 掌心速度，单位/秒（归一化坐标系） */
  velocity: Vec2
}

export type Projectile = { pos: Vec2; vel: Vec2; born: number }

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

/** MediaPipe 21 点索引 */
export const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_TIP: 20,
} as const
