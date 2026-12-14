import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import waitOn from 'wait-on'

// 读取仓库根的 .env，让等待的端口与 server / web 配置保持一致
const root = resolve(import.meta.dirname, '..')
const envFile = resolve(root, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)

const host = process.env.HOST && process.env.HOST !== '0.0.0.0' ? process.env.HOST : '127.0.0.1'
const port = Number(process.env.PORT ?? 52188)
const resource = host.includes(':') ? `tcp:[${host}]:${port}` : `tcp:${host}:${port}`

try {
  await waitOn({ resources: [resource], timeout: 60_000 })
} catch {
  console.error(`[dev] 等待 API ${resource} 超时，请检查服务端日志或 .env 中的 PORT。`)
  process.exit(1)
}
