/* loveq 本地服务：静态站点 + 网易云 API 同源代理 + 音频中转 */
const fs = require('fs')
const path = require('path')
const http = require('http')
const express = require('express')
const { serveNcmApi } = require('NeteaseCloudMusicApi')

/* 兼容两种放法：
   1) 压缩包：loveq-server/server.js 与 ../site 同级
   2) 直接传到仓库根目录：index.html 和 server.js 放在一起 */
const SITE_DIR = [
  path.resolve(__dirname, 'site'),
  __dirname,
  path.resolve(__dirname, '..', 'site')
].find((dir) => fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, 'js')))
  || path.resolve(__dirname, '..', 'site')
const PORT = Number(process.env.PORT || 8080)
const API_PORT = Number(process.env.API_PORT || 39000)

const app = express()
app.disable('x-powered-by')

/* ---------- 网易云 API 同源代理 ---------- */
app.use('/api', async (req, res) => {
  const target = `http://127.0.0.1:${API_PORT}${req.originalUrl.replace(/^\/api/, '')}`
  try {
    const headers = { 'user-agent': 'loveq-local/1.0' }
    if (req.headers.cookie) headers.cookie = req.headers.cookie
    const r = await fetch(target, { method: req.method, headers })
    const body = Buffer.from(await r.arrayBuffer())
    const type = r.headers.get('content-type') || 'application/json; charset=utf-8'
    res.status(r.status)
    res.set('content-type', type)
    res.set('cache-control', 'no-store')
    const setCookie = r.headers.getSetCookie ? r.headers.getSetCookie() : []
    if (setCookie.length) res.setHeader('set-cookie', setCookie)
    res.send(body)
  } catch (e) {
    res.status(502).json({ code: 502, message: '网易云 API 未就绪：' + e.message })
  }
})

/* ---------- 音频中转（处理 http 混合内容 / Range） ---------- */
app.get('/audio', async (req, res) => {
  const raw = String(req.query.url || '')
  if (!/^https?:\/\//i.test(raw)) return res.status(400).send('bad url')
  try {
    const headers = {}
    if (req.headers.range) headers.range = req.headers.range
    const r = await fetch(raw, { headers, redirect: 'follow' })
    res.status(r.status)
    const keep = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified']
    keep.forEach((k) => {
      const v = r.headers.get(k)
      if (v) res.set(k, v)
    })
    res.set('cache-control', 'no-store')
    if (!r.body) return res.end()
    for await (const chunk of r.body) res.write(chunk)
    res.end()
  } catch (e) {
    res.status(502).send('audio proxy error: ' + e.message)
  }
})

/* ---------- 静态站点 ---------- */
/* 网站文件放在仓库根目录时，别把服务端文件、日志、依赖目录也当静态资源发出去 */
const BLOCK = /^\/(?:server\.js|package(?:-lock)?\.json|server\.log|ncm\.log|启动一起听\.bat|node_modules|shots|verify\d*\.js|shot\.js|wide\.js|flicker\d*\.js)(?:\/|$)/i
app.use((req, res, next) => {
  if (BLOCK.test(req.path)) return res.status(404).type('txt').send('Not found')
  next()
})

app.use(express.static(SITE_DIR, {
  etag: false,
  lastModified: false,
  setHeaders(res) {
    res.set('cache-control', 'no-cache')
  }
}))
app.get('*', (req, res) => res.sendFile(path.join(SITE_DIR, 'index.html')))

async function start() {
  await serveNcmApi({ port: API_PORT, checkVersion: false })
  app.listen(PORT, '0.0.0.0', () => {
    const nets = require('os').networkInterfaces()
    const lan = []
    Object.values(nets).forEach((list) => (list || []).forEach((n) => {
      if (n.family === 'IPv4' && !n.internal) lan.push(n.address)
    }))
    console.log('')
    console.log('  loveq 已启动')
    console.log('  站点目录：' + SITE_DIR)
    console.log('  本机打开：http://localhost:' + PORT)
    lan.forEach((ip) => console.log('  同一 Wi-Fi 打开：http://' + ip + ':' + PORT))
    console.log('  （手机和电脑要在同一个 Wi-Fi；保持这个窗口不要关）')
    console.log('')
  })
}

start().catch((e) => {
  console.error('启动失败：', e)
  process.exit(1)
})
