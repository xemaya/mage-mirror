// 摄像头启动 UX 的 e2e 守护：按钮即时出现 / 授权进入 / 拒绝有明确报错。
// 跑：npm run build && node harness/camera-ux.mjs
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'

const PORT = 4173
const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const fail = (m) => { console.error('❌ ' + m); process.exitCode = 1 }
const ok = (m) => console.log('✅ ' + m)

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT)], { stdio: 'ignore', shell: true })
await new Promise((r) => setTimeout(r, 3000))

// Test 1: 开始按钮即时出现（不等 6s 模型加载）
{
  const b = await chromium.launch({ args: GL })
  const p = await b.newPage()
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' })
  try {
    await p.waitForSelector('#start', { state: 'visible', timeout: 1500 })
    ok('开始按钮即时出现(<1.5s)')
  } catch { fail('开始按钮未即时出现') }
  await b.close()
}

// Test 2: 授权摄像头 → overlay 隐藏、进入施法
{
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...GL] })
  const p = await b.newPage()
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' })
  try {
    await p.click('#start', { timeout: 3000 })
    await p.waitForFunction(() => {
      const o = document.getElementById('overlay')
      return o && getComputedStyle(o).display === 'none'
    }, { timeout: 25000 }) // headless swiftshader 下模型加载~10s；真机更快
    ok('授权后 overlay 隐藏、进入施法')
  } catch { fail('授权后未进入(overlay 未隐藏)') }
  await b.close()
}

// Test 3: 拒绝授权 → 显示含「摄像头」的明确报错
{
  const b = await chromium.launch({ args: GL })
  const p = await b.newPage()
  await p.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }))
  })
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' })
  try {
    await p.click('#start', { timeout: 3000 })
    await p.waitForFunction(() => {
      const s = document.getElementById('status')
      return s && /摄像头/.test(s.textContent || '') && s.classList.contains('err')
    }, { timeout: 5000 })
    ok('拒绝授权后显示明确报错')
  } catch { fail('拒绝授权后无明确报错') }
  await b.close()
}

server.kill()
console.log(process.exitCode ? '\n=== CAMERA-UX FAIL ===' : '\n=== CAMERA-UX PASS ===')
