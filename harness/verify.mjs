// 确定性视觉质检（ship 闸门）：握球→挥手抛出→火尾，截帧断言。
// 模型 v3：全场一颗火球(MagicBall)被手握住/挥手抛飞。宽屏视口验证不压扁(火球要圆)。
// 跑：npm run build && node harness/verify.mjs
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'

// 一只手的 21 点模板(张开手掌)；ThrowSpell 只用掌心，姿势无所谓，平移到目标 cx/cy
const HAND = [[0.5,0.8],[0.4,0.74],[0.36,0.68],[0.34,0.62],[0.32,0.56],[0.46,0.62],[0.45,0.52],[0.44,0.44],[0.43,0.36],[0.5,0.6],[0.5,0.5],[0.5,0.42],[0.5,0.34],[0.54,0.62],[0.55,0.52],[0.56,0.45],[0.57,0.38],[0.58,0.64],[0.59,0.56],[0.6,0.5],[0.61,0.44]]
const ORIG = { x: 0.5, y: 0.62 } // HAND 模板的掌心(腕+4MCP 均值)近似
const handAt = (cx, cy) => HAND.map(([x, y]) => ({ x: x + (cx - ORIG.x), y: y + (cy - ORIG.y), z: 0 }))

// —— 生成帧序列 + 记录各阶段索引区间 ——
const frames = []
const seg = {}
const present = (cx, cy) => frames.push({ hands: [handAt(cx, cy)] })
const absent = () => frames.push({ hands: [] })
const mark = (name) => { seg[name] = { start: frames.length } }
const close = (name) => { seg[name].end = frames.length }

mark('idle'); for (let i = 0; i < 4; i++) absent(); close('idle')                        // 没出手:噪声本底基准
mark('center'); for (let i = 0; i < 25; i++) present(0.5, 0.5); close('center')         // 握球静止(居中)
for (let i = 0; i < 25; i++) { const t = i / 24; present(0.5 + 0.3 * t, 0.5 - 0.05 * t) } // 慢移到右(不触发抛)
mark('right'); for (let i = 0; i < 16; i++) present(0.8, 0.45); close('right')           // 握球静止(画面右)
for (let i = 0; i < 25; i++) { const t = i / 24; present(0.8 - 0.3 * t, 0.45 + 0.05 * t) } // 慢移回中
for (let i = 0; i < 12; i++) present(0.5, 0.5)                                            // 静置(冷却归零)
mark('throw'); present(0.55, 0.49); present(0.6, 0.48); present(0.65, 0.47); close('throw') // 快速挥手→抛出
mark('fly'); for (let i = 0; i < 80; i++) absent(); close('fly')                          // 手离开,火球带尾飞行

// 区域平均亮度。swiftshader 读回有均匀亮噪点 → 用「信号区 vs 对照区」的空间对比抵消它，
// 比全屏计数可靠得多。返回几个关键区域的平均亮度 + 粗网格峰值。
async function measure(page) {
  return await page.evaluate(() => {
    const c = document.getElementById('gl'), w = c.width, h = c.height
    const t = document.createElement('canvas'); t.width = w; t.height = h
    const ctx = t.getContext('2d')
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h) // 叠黑底=用户看到的画面
    ctx.drawImage(c, 0, 0)
    const d = ctx.getImageData(0, 0, w, h).data
    const boxMean = (x0, y0, x1, y1) => {
      let s = 0, n = 0
      for (let y = (y0 * h) | 0; y < (y1 * h) | 0; y += 2)
        for (let x = (x0 * w) | 0; x < (x1 * w) | 0; x += 2) {
          const i = (y * w + x) * 4; s += d[i] + d[i + 1] + d[i + 2]; n++
        }
      return n ? s / n : 0
    }
    let peak = 0
    for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 6; gx++)
      peak = Math.max(peak, boxMean(gx / 6, gy / 4, (gx + 1) / 6, (gy + 1) / 4))
    // 亮斑包围盒(像素)→ 宽高比,验证火球是圆的不被拉扁
    let minx = w, maxx = -1, miny = h, maxy = -1, n = 0
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const i = (y * w + x) * 4
      if (d[i] + d[i + 1] + d[i + 2] > 540) {
        n++; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y
      }
    }
    const ratio = n > 20 && maxy > miny ? (maxx - minx) / (maxy - miny) : 0
    return {
      center: boxMean(0.42, 0.40, 0.58, 0.58),
      left: boxMean(0.08, 0.34, 0.36, 0.62),
      right: boxMean(0.64, 0.34, 0.92, 0.62),
      ctrl: boxMean(0.0, 0.0, 0.16, 0.16), // 角落=噪声本底
      peak, ratio, n,
    }
  })
}

const PORT = 4173
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT)], { stdio: 'ignore', shell: true })
await new Promise((r) => setTimeout(r, 3000))

const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const browser = await chromium.launch({ args: GL })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }) // 16:9 宽屏,验证不压扁
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`http://localhost:${PORT}/?freeze=1`)
await page.waitForFunction('window.__mage !== undefined', { timeout: 10000 })

const samples = []
for (const f of frames) {
  await page.evaluate((fr) => window.__mage.feed(fr, 0.016), f)
  samples.push(await measure(page))
}

const fail = (m) => { console.error('❌ ' + m); process.exitCode = 1 }
const ok = (m) => console.log('✅ ' + m)
const at = (s) => samples[s]
const idle = at(seg.idle.end - 1) // 还没出手的空闲帧，作为噪声本底基准

// A. 握球：center 区明显比角落对照亮(火球聚在手心),且明显比空闲时亮
const armed = at(seg.center.end - 1)
armed.center > armed.ctrl * 3 && armed.center > idle.center * 2
  ? ok(`握火球在手心: center=${armed.center.toFixed(0)} vs 角落=${armed.ctrl.toFixed(0)} / 空闲=${idle.center.toFixed(0)}`)
  : fail(`握火球未聚于手心: center=${armed.center.toFixed(0)} ctrl=${armed.ctrl.toFixed(0)} idle=${idle.center.toFixed(0)}`)

// B. 镜像X：手在画面右 → 火球在屏幕左,左区应远亮于右区
const right = at(seg.right.end - 1)
right.left > right.right * 2.5
  ? ok(`镜像X守护：右手→屏幕左 左区=${right.left.toFixed(0)} ≫ 右区=${right.right.toFixed(0)}`)
  : fail(`镜像X失败：左区=${right.left.toFixed(0)} 右区=${right.right.toFixed(0)}(左应≫右)`)

// B2. 不压扁：宽屏视口下,握持火球的亮斑宽高比应接近 1(圆),不被横向拉扁
armed.ratio > 0.6 && armed.ratio < 1.6
  ? ok(`火球不压扁: 宽高比=${armed.ratio.toFixed(2)}(≈1 为圆)`)
  : fail(`火球被压扁: 宽高比=${armed.ratio.toFixed(2)}(应 0.6~1.6;远大=横向拉扁)`)

// C. 抛出+火尾：手已离开(fly),画面里仍有集中亮斑(飞行火球/火尾)远超空闲峰值
const flyEarly = at(seg.fly.start + 4)
flyEarly.peak > idle.peak * 2 && flyEarly.peak > 40
  ? ok(`抛出火球+火尾飞行: 峰值=${flyEarly.peak.toFixed(0)} vs 空闲峰值=${idle.peak.toFixed(0)}(手已离开)`)
  : fail(`抛出后无火球/火尾: 峰值=${flyEarly.peak.toFixed(0)} 空闲峰值=${idle.peak.toFixed(0)}`)

// D. 不闪烁：center 静止段相邻帧 center 亮度变化率 < 60%
let maxJump = 0
for (let i = seg.center.start + 6; i < seg.center.end; i++) {
  const a = samples[i - 1].center, b = samples[i].center
  if (a > 10) maxJump = Math.max(maxJump, Math.abs(b - a) / a)
}
maxJump < 0.6 ? ok(`握球段不闪烁，最大跳变 ${(maxJump * 100).toFixed(0)}%`) : fail(`握球段闪烁 ${(maxJump * 100).toFixed(0)}%`)

// E. 无 console 错误
errors.length === 0 ? ok('无 console 错误') : fail('console 错误: ' + errors.join(' | '))

await browser.close()
server.kill()
console.log(process.exitCode ? '\n=== HARNESS FAIL ===' : '\n=== HARNESS PASS ===')
