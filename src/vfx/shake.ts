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
