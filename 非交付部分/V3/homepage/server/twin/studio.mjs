import { createServer } from 'node:http'
import app from './dist/server/index.js'

const port = Number(process.env.PORT || 7860)
createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('小康分身 · 个人主页问答服务')
      return
    }
    const headers = new Headers()
    for (const key of ['origin', 'content-type']) {
      if (typeof req.headers[key] === 'string') headers.set(key, req.headers[key])
    }
    headers.set('cf-connecting-ip', req.socket.remoteAddress || 'shared')
    const request = new Request(new URL(req.url, 'http://localhost'), {
      method: req.method,
      headers,
      ...(req.method === 'POST' && { body: req, duplex: 'half' }),
    })
    const result = await app.fetch(request, { MODEL_API_KEY: process.env.MODEL_API_KEY })
    res.writeHead(result.status, Object.fromEntries(result.headers))
    res.end(Buffer.from(await result.arrayBuffer()))
  } catch {
    res.writeHead(400)
    res.end()
  }
}).listen(port, '0.0.0.0')
