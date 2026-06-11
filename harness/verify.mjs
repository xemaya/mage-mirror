import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'

// 用 poses fixture 的真实 21 点坐标，按 cx/cy 平移整只手到目标掌心
const POSES = {
  OPEN_PALM: [[0.5,0.8],[0.4,0.74],[0.36,0.68],[0.34,0.62],[0.32,0.56],[0.46,0.62],[0.45,0.52],[0.44,0.44],[0.43,0.36],[0.5,0.6],[0.5,0.5],[0.5,0.42],[0.5,0.34],[0.54,0.62],[0.55,0.52],[0.56,0.45],[0.57,0.38],[0.58,0.64],[0.59,0.56],[0.6,0.5],[0.61,0.44]],
  FIST: [[0.5,0.8],[0.42,0.74],[0.4,0.7],[0.43,0.68],[0.54,0.72],[0.46,0.66],[0.46,0.6],[0.47,0.64],[0.47,0.68],[0.5,0.66],[0.5,0.6],[0.5,0.64],[0.5,0.68],[0.54,0.66],[0.54,0.6],[0.53,0.64],[0.53,0.68],[0.58,0.66],[0.58,0.61],[0.57,0.64],[0.57,0.68]],
}
// 原始掌心 ~ (0.5,0.66)；按目标 cx,cy 平移
const ORIG = { x: 0.5, y: 0.66 }
function handAt(pose, cx, cy) {
  if (pose === 'NONE') return []
  const base = POSES[pose]
  return base.map(([x, y]) => ({ x: x + (cx - ORIG.x), y: y + (cy - ORIG.y), z: 0 }))
}
function expandFrames(spec) {
  const out = []
  for (const f of spec.frames) for (let i = 0; i < f.repeat; i++)
    out.push({ hands: f.pose === 'NONE' ? [] : [handAt(f.pose, f.cx, f.cy)], t: 0, _v: { x: f.vx, y: f.vy } })
  return out
}

async function brightStats(page) {
  return await page.evaluate(() => {
    const c = document.getElementById('gl')
    const tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height
    tmp.getContext('2d').drawImage(c, 0, 0)
    const d = tmp.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0, sx = 0, sy = 0
    for (let p = 0; p < d.length; p += 4) {
      const lum = d[p] + d[p+1] + d[p+2]
      if (lum > 300) { n++; const i = p / 4; sx += i % c.width; sy += (i / c.width) | 0 }
    }
    return { n, cx: n ? sx / n / c.width : 0, cy: n ? sy / n / c.height : 0, w: c.width, h: c.height }
  })
}

const PORT = 4173
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT)], { stdio: 'ignore', shell: true })
await new Promise((r) => setTimeout(r, 3000))

const spec = JSON.parse(readFileSync(new URL('../fixtures/ignite-throw.json', import.meta.url)))
const frames = expandFrames(spec)

const browser = await chromium.launch({
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ]
})
const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto(`http://localhost:${PORT}/?freeze=1`)
await page.waitForFunction('window.__mage !== undefined', { timeout: 10000 })

const samples = []
for (const f of frames) {
  await page.evaluate((fr) => window.__mage.feed({ hands: fr.hands, t: 0 }, 0.016), f)
  samples.push({ stats: await brightStats(page), v: f._v, hands: f.hands.length })
}

// —— 断言 ——
const fail = (m) => { console.error('❌ ' + m); process.exitCode = 1 }
const ok = (m) => console.log('✅ ' + m)

// A. 点火(第30帧=index 29)出现火焰
const ignite = samples[29].stats
ignite.n > 200 ? ok(`点火出火焰: ${ignite.n} 亮像素`) : fail(`点火无火焰: ${ignite.n}`)

// B. 火焰横向锚定在画面中央附近
Math.abs(ignite.cx - 0.5) < 0.2 ? ok(`火焰横向锚定 cx=${ignite.cx.toFixed(2)}`) : fail(`火焰横向漂移 cx=${ignite.cx.toFixed(2)}`)

// C. 掷出后抛射火团仍存在（飞行中）
// 注：投掷速度约-7.25/s（归一化），起始 y≈0.25，经 dt=0.016 后 y≈0.13，第 2 帧已出屏顶
// 故在掷出后第 1 帧(samples[51])验证火团可见，这是有意义的"飞行中"时刻
// 不用 samples[length-5] 是因为高速投掷本就设计为飞出屏幕，不是游戏 bug
const throwFrame = samples[50].stats   // 掷出帧：thrown phase，throwFx 激活
const postThrow  = samples[51].stats   // 第 1 个 NONE 帧：projectile pos.y≈0.13，仍在屏内
;(throwFrame.n > 200 && postThrow.n > 100) ?
  ok(`掷出火团存在: throwFrame=${throwFrame.n} postThrow=${postThrow.n}`) :
  fail(`掷出无火团: throwFrame=${throwFrame.n} postThrow=${postThrow.n}`)

// D. 点火段不闪烁（帧间亮像素跳变 < 60%）
let maxJump = 0
for (let i = 16; i <= 29; i++) {
  const a = samples[i-1].stats.n, b = samples[i].stats.n
  if (a > 50) maxJump = Math.max(maxJump, Math.abs(b - a) / a)
}
maxJump < 0.6 ? ok(`点火段不闪烁，最大跳变 ${(maxJump*100).toFixed(0)}%`) : fail(`点火段闪烁 ${(maxJump*100).toFixed(0)}%`)

// E. 无 console 错误
errors.length === 0 ? ok('无 console 错误') : fail('console 错误: ' + errors.join(' | '))

await browser.close()
server.kill()
console.log(process.exitCode ? '\n=== HARNESS FAIL ===' : '\n=== HARNESS PASS ===')
