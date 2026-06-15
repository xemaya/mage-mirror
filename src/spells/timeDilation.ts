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
