import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_IMAGE_BYTES } from '@cardvault/shared/constants'

/** 服务端包目录：src/ 与打包后的 dist/ 都在 apps/server 下 */
export const PACKAGE_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
/** 仓库根目录：.env、默认 data/ 与迁移目录都相对它解析 */
export const ROOT = resolve(PACKAGE_ROOT, '..', '..')

/**
 * 轻量 .env 读取：只补齐未设置的变量。
 * 显式传入的环境变量优先，测试/部署时可覆盖 .env。
 */
function loadDotEnv(file: string): void {
  try {
    const text = readFileSync(file, 'utf8')
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim()
      if (!line || line.startsWith('#')) continue
      const eq = line.indexOf('=')
      if (eq < 0) continue
      const key = line.slice(0, eq).trim()
      let value = line.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined) process.env[key] = value
    }
  } catch {
    // .env 不存在或不可读时使用默认值
  }
}

loadDotEnv(join(ROOT, '.env'))

const port = Number(process.env.PORT ?? 52188)
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error(`PORT 不是合法端口: ${process.env.PORT}`)
}

const publicUrl = (process.env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/, '')
const dataDir = resolve(ROOT, process.env.DATA_DIR ?? './data')
const dbPath = process.env.DB_PATH ? resolve(ROOT, process.env.DB_PATH) : join(dataDir, 'vault.db')
const qqAppId = process.env.QQ_APP_ID?.trim() ?? ''
const qqAppKey = process.env.QQ_APP_KEY?.trim() ?? ''
const devAuth = process.env.DEV_AUTH === '1'
// 0 = 永久会话；单用户私人应用默认不掉线，需要固定期限时设置 SESSION_DAYS=30
const sessionDays = Number(process.env.SESSION_DAYS ?? 0)
if (!Number.isInteger(sessionDays) || sessionDays < 0) {
  throw new Error(`SESSION_DAYS 必须是非负整数（0 表示永久）: ${process.env.SESSION_DAYS}`)
}
const sessionAccessTtlSec = Number(process.env.AUTH_ACCESS_TTL_SEC ?? 2 * 60 * 60)
if (!Number.isInteger(sessionAccessTtlSec) || sessionAccessTtlSec <= 0) {
  throw new Error(`AUTH_ACCESS_TTL_SEC 必须是正整数: ${process.env.AUTH_ACCESS_TTL_SEC}`)
}
// 浏览器对 Cookie 生命周期的实际上限（Chrome 会把超过 400 天的 Max-Age 静默截断）
const SESSION_COOKIE_CAP_SEC = 400 * 24 * 60 * 60
// refresh token 每次轮换都会顺延有效期；永久模式按浏览器 400 天上限滚动
const sessionRefreshTtlSec = sessionDays === 0 ? SESSION_COOKIE_CAP_SEC : sessionDays * 24 * 60 * 60

function envEnabled(name: string, fallback: boolean): boolean {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  return !['0', 'false', 'off', 'no'].includes(raw.trim().toLowerCase())
}

const qqAuthEnabled = envEnabled('AUTH_QQ_ENABLED', true)
const passwordAuthEnabled = envEnabled('AUTH_PASSWORD_ENABLED', true)
const passkeyAuthEnabled = envEnabled('AUTH_PASSKEY_ENABLED', true)
const allowRegister = envEnabled('AUTH_ALLOW_REGISTER', false)
const bootstrapUsername = process.env.AUTH_BOOTSTRAP_USERNAME?.trim() ?? ''
const bootstrapPassword = process.env.AUTH_BOOTSTRAP_PASSWORD ?? ''

if (!qqAuthEnabled && !passwordAuthEnabled && !passkeyAuthEnabled && !devAuth) {
  throw new Error(
    '至少需要开启一种登录方式：AUTH_QQ_ENABLED / AUTH_PASSWORD_ENABLED / AUTH_PASSKEY_ENABLED',
  )
}
if (bootstrapPassword && !passwordAuthEnabled) {
  console.warn('[cardvault] AUTH_PASSWORD_ENABLED=0 时忽略 AUTH_BOOTSTRAP_* 配置')
}

function normalizeOrigin(value: string): string {
  return new URL(value).origin
}

const webauthnOrigins: string[] = (() => {
  const configured = process.env.WEBAUTHN_ORIGINS?.trim()
  if (configured) {
    const list = configured
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map(normalizeOrigin)
    if (list.length === 0) throw new Error('WEBAUTHN_ORIGINS 不能为空')
    return [...new Set(list)]
  }
  const origins = new Set<string>([normalizeOrigin(publicUrl)])
  if (process.env.NODE_ENV !== 'production') {
    const webPort = Number(process.env.WEB_PORT ?? 5173)
    origins.add(`http://localhost:${webPort}`)
    origins.add(`http://127.0.0.1:${webPort}`)
    const devWebOrigin = process.env.DEV_WEB_ORIGIN?.trim()
    if (devWebOrigin) origins.add(normalizeOrigin(devWebOrigin))
  }
  return [...origins]
})()
const webauthnRpId = process.env.WEBAUTHN_RP_ID?.trim() || new URL(webauthnOrigins[0]!).hostname

/** SessionManager 的 HS256 密钥：优先环境变量，否则持久化在数据目录，重启后会话不失效 */
function loadAuthSecret(): string {
  const fromEnv = process.env.AUTH_SESSION_SECRET?.trim()
  if (fromEnv) {
    if (fromEnv.length < 32) throw new Error('AUTH_SESSION_SECRET 至少需要 32 个字符')
    return fromEnv
  }
  const file = join(dataDir, '.auth-secret')
  try {
    const existing = readFileSync(file, 'utf8').trim()
    if (existing.length >= 32) return existing
  } catch {
    // 首次生成本地密钥文件
  }
  const generated = randomBytes(48).toString('base64url')
  writeFileSync(file, generated, { mode: 0o600 })
  return generated
}

mkdirSync(dataDir, { recursive: true })

export const config = {
  root: ROOT,
  host: process.env.HOST ?? '0.0.0.0',
  port,
  publicUrl,
  dataDir,
  dbPath,
  distDir: join(PACKAGE_ROOT, 'dist', 'client'),
  migrationsDir: join(PACKAGE_ROOT, 'drizzle', 'sqlite'),
  qqAppId,
  qqAppKey,
  qqAuthEnabled,
  qqOAuthEnabled: qqAuthEnabled && Boolean(qqAppId && qqAppKey),
  passwordAuthEnabled,
  passkeyAuthEnabled,
  allowRegister,
  bootstrapUsername,
  bootstrapPassword,
  webauthnOrigins,
  webauthnRpId,
  webauthnRpName: 'CardVault',
  authSecret: loadAuthSecret(),
  sessionAccessTtlSec,
  sessionRefreshTtlSec,
  devAuth,
  secureCookies: publicUrl.startsWith('https://'),
  loginAttemptTtlMs: 10 * 60 * 1000,
  maxImageBytes: MAX_IMAGE_BYTES,
  maxBodyBytes: 24 * 1024 * 1024,
  qqCallbackUrl: `${publicUrl}/api/auth/qq/callback`,
} as const

if (!config.qqOAuthEnabled) {
  console.warn(
    '[cardvault] QQ_APP_ID / QQ_APP_KEY 未配置：官方 QQ 互联跳转登录不可用（腾讯扫码登录不受影响）。' +
      (config.devAuth ? ' 已启用 DEV_AUTH 开发登录。' : ''),
  )
}
if (config.devAuth) {
  console.warn('[cardvault] DEV_AUTH=1：开发登录入口已开启，请勿在生产环境使用。')
}
