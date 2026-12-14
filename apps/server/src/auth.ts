import { randomBytes } from 'node:crypto'
import type { Context } from 'hono'
import { setCookie } from 'hono/cookie'
import { and, eq, lt } from 'drizzle-orm'
import {
  PasswordProvider,
  SessionManager,
  WebAuthProvider,
  createDefaultIdentityResolver,
  createDrizzleOidcLinkStore,
  createDrizzlePasswordStore,
  createDrizzleSessionStore,
  createDrizzleUserStore,
  createDrizzleWebauthnCredentialStore,
  type IdentityResolver,
  type LocalUser,
  type OidcLinkStore,
  type PasswordStore,
  type SessionTokens,
  type UserStore,
} from '@homurajs/auth'
import { createMemoryTtlKv } from '@homurajs/core'
import { AUTH_ACCESS_COOKIE, AUTH_REFRESH_COOKIE } from '@cardvault/shared/constants'
import { config } from './config.ts'
import { db } from './db.ts'
import { HttpError } from './http.ts'
import { loginAttempts, refreshTokens } from './schema.ts'

export interface AuthUser {
  id: string
  username: string | null
  nickname: string
  avatarUrl: string | null
}

export interface AuthRuntime {
  sessions: SessionManager
  userStore: UserStore
  linkStore: OidcLinkStore
  passwordStore: PasswordStore
  passwordProvider: PasswordProvider
  webauthn: WebAuthProvider
  identityResolver: IdentityResolver
}

let runtime: AuthRuntime | null = null

function displayName(user: Pick<LocalUser, 'nickname' | 'username'>): string {
  return user.nickname ?? user.username ?? '收藏者'
}

export function publicUser(user: LocalUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    nickname: displayName(user),
    avatarUrl: user.avatarUrl,
  }
}

function sessionProfile(user: LocalUser): { sub: string; nickname?: string; avatarUrl?: string } {
  return {
    sub: user.id,
    nickname: displayName(user),
    ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
  }
}

async function bootstrapAccount(auth: AuthRuntime): Promise<void> {
  if (!config.passwordAuthEnabled) return
  const username = config.bootstrapUsername
  const password = config.bootstrapPassword
  if (!username || !password) return
  if (Array.from(username).length > 40) {
    console.warn('[cardvault] AUTH_BOOTSTRAP_USERNAME 超过 40 个字符，已跳过初始账号创建')
    return
  }
  if (password.length < 8) {
    console.warn('[cardvault] AUTH_BOOTSTRAP_PASSWORD 至少需要 8 个字符，已跳过初始账号创建')
    return
  }
  const existing = await auth.userStore.findByUsername(username)
  if (existing) {
    if (!(await auth.passwordStore.findByUserId(existing.id))) {
      await auth.passwordProvider.setPassword(existing.id, password)
      console.log(`[cardvault] 已为配置的账号「${username}」补设密码`)
    }
    return
  }
  await auth.passwordProvider.register({
    username,
    password,
    nickname: username.slice(0, 40),
  })
  console.log(`[cardvault] 已创建环境变量配置的账号「${username}」`)
}

/** 初始化 homurajs/auth 运行时的表存储、会话与凭证 Provider（幂等） */
export async function initAuth(): Promise<AuthRuntime> {
  if (runtime) return runtime
  const database = db()
  const userStore = createDrizzleUserStore(database)
  const linkStore = createDrizzleOidcLinkStore(database)
  const passwordStore = createDrizzlePasswordStore(database)
  const passwordProvider = new PasswordProvider({ userStore, passwordStore })
  const identityResolver = createDefaultIdentityResolver(userStore, linkStore, { jit: true })
  const sessions = new SessionManager(
    {
      secret: config.authSecret,
      accessTokenTtlSec: config.sessionAccessTtlSec,
      refreshTokenTtlSec: config.sessionRefreshTtlSec,
      cookieNames: { access: AUTH_ACCESS_COOKIE, refresh: AUTH_REFRESH_COOKIE },
    },
    createDrizzleSessionStore(database),
  )
  const webauthn = new WebAuthProvider({
    rpId: config.webauthnRpId,
    rpName: config.webauthnRpName,
    origin: config.webauthnOrigins,
    credentialStore: createDrizzleWebauthnCredentialStore(database),
    userStore,
    challengeKv: createMemoryTtlKv(),
    policy: { residentKey: 'required', userVerification: 'preferred' },
  })
  runtime = {
    sessions,
    userStore,
    linkStore,
    passwordStore,
    passwordProvider,
    webauthn,
    identityResolver,
  }
  await bootstrapAccount(runtime)
  return runtime
}

export function getAuth(): AuthRuntime {
  if (!runtime) throw new Error('认证模块尚未初始化')
  return runtime
}

export function setSessionCookies(c: Context, tokens: SessionTokens): void {
  const { sessions } = getAuth()
  const names = sessions.cookies
  const common = {
    httpOnly: true,
    sameSite: 'Lax' as const,
    secure: config.secureCookies,
    path: '/',
  }
  setCookie(c, names.access, tokens.accessToken, {
    ...common,
    maxAge: sessions.accessTokenTtlSec,
  })
  setCookie(c, names.refresh, tokens.refreshToken, {
    ...common,
    maxAge: sessions.refreshTokenTtlSec,
  })
}

export async function createSessionForUser(c: Context, user: LocalUser): Promise<SessionTokens> {
  const tokens = await getAuth().sessions.createSession(sessionProfile(user))
  setSessionCookies(c, tokens)
  return tokens
}

function sessionClaimsUser(c: Context): { sub: string } | null {
  const claims = c.get('auth')
  return claims ? { sub: claims.sub } : null
}

export async function getSessionUser(c: Context): Promise<AuthUser | null> {
  const claims = sessionClaimsUser(c)
  if (!claims) return null
  const user = await getAuth().userStore.findById(claims.sub)
  return user ? publicUser(user) : null
}

export async function requireUser(c: Context): Promise<AuthUser> {
  const user = await getSessionUser(c)
  if (!user) throw new HttpError(401, '尚未登录', 'unauthorized')
  return user
}

/** 允许删除最后一枚通行密钥的前提：账号还保留密码或外部身份（QQ / 开发登录） */
export async function hasOtherLoginMethod(userId: string): Promise<boolean> {
  const auth = getAuth()
  if (await auth.passwordStore.findByUserId(userId)) return true
  const links = await auth.linkStore.findByUserId(userId)
  return links.length > 0
}

/* ────────────────────────── 身份解析 ────────────────────────── */

export interface QqIdentity {
  /** oidc_identity_links.provider_sub：沿用旧 qq_open_id 的格式以兼容已有用户 */
  key: string
  nickname: string
  avatarUrl: string | null
}

/** 通过 homurajs/auth 的 Identity Resolver 把 QQ / 开发身份映射到本地用户 */
export async function resolveQqUser(identity: QqIdentity): Promise<LocalUser> {
  const auth = getAuth()
  let user = await auth.identityResolver.resolve('qq', identity.key, {
    nickname: identity.nickname,
    avatarUrl: identity.avatarUrl ?? undefined,
  })
  const patch: { nickname?: string; avatarUrl?: string } = {}
  if (identity.nickname && user.nickname !== identity.nickname) patch.nickname = identity.nickname
  if (identity.avatarUrl && user.avatarUrl !== identity.avatarUrl) {
    patch.avatarUrl = identity.avatarUrl
  }
  if (Object.keys(patch).length > 0) user = await auth.userStore.update(user.id, patch)
  return user
}

/** 开发登录：沿用旧的 dev:local 身份键，迁移后仍落到同一个本地用户 */
export async function devLogin(c: Context): Promise<AuthUser> {
  const nickname = (process.env.DEV_USER_NAME ?? '人').slice(0, 40)
  const user = await resolveQqUser({ key: 'dev:local', nickname, avatarUrl: null })
  await createSessionForUser(c, user)
  return publicUser(user)
}

/* ────────────────────────── 登录握手 ────────────────────────── */

export type AttemptMode = 'qqqr' | 'direct'

export interface LoginAttemptInfo {
  token: string
  mode: string
  status: string
  userId: string | null
  createdAt: number
  expiresAt: number
  expired: boolean
  qrsig: string | null
  ptqrtoken: string | null
  qqUin: string | null
}

export async function createLoginAttempt(mode: AttemptMode): Promise<LoginAttemptInfo> {
  const now = Date.now()
  // 顺手清掉一天前的过期握手，表不会无限增长
  await db()
    .delete(loginAttempts)
    .where(lt(loginAttempts.expiresAt, now - 24 * 60 * 60 * 1000))
  const token = randomBytes(24).toString('base64url')
  const expiresAt = now + config.loginAttemptTtlMs
  await db()
    .insert(loginAttempts)
    .values({ token, mode, status: 'pending', createdAt: now, expiresAt })
  return {
    token,
    mode,
    status: 'pending',
    userId: null,
    createdAt: now,
    expiresAt,
    expired: false,
    qrsig: null,
    ptqrtoken: null,
    qqUin: null,
  }
}

export async function getLoginAttempt(token: string): Promise<LoginAttemptInfo | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null
  const rows = await db()
    .select()
    .from(loginAttempts)
    .where(eq(loginAttempts.token, token))
    .limit(1)
  const row = rows[0]
  if (!row) return null
  return {
    token: row.token,
    mode: row.mode,
    status: row.status,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    expired: row.expiresAt <= Date.now(),
    qrsig: row.qrsig,
    ptqrtoken: row.ptqrtoken,
    qqUin: row.qqUin,
  }
}

export async function markAttemptAuthorized(token: string, userId: string): Promise<boolean> {
  const attempt = await getLoginAttempt(token)
  if (!attempt || attempt.expired) return false
  await db()
    .update(loginAttempts)
    .set({ status: 'authorized', userId, claimedAt: null })
    .where(eq(loginAttempts.token, token))
  return true
}

/* ────────────────────── 腾讯 ptlogin2 扫码登录 ──────────────────────
 *
 * 不依赖 QQ 互联应用配置：直接使用腾讯自家的网页扫码登录通道，
 * 扫码确认后从回调 URL 的 uin 参数取到 QQ 号（唯一身份）。
 * qrsig 与 ptqrtoken 只在服务端保存，浏览器只拿到我们自己的握手 token。
 */

const PTLOGIN_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
const PTLOGIN_REFERER = 'https://xui.ptlogin2.qq.com/'
const PTLOGIN_APPID = '549000912'
const PTLOGIN_DAID = '5'
const PTLOGIN_U1 = 'https://qzs.qq.com/qzone/v6/blog/common/blank.html'

/** 腾讯 ptlogin 的 hash33：ptqrtoken = hash33(qrsig) */
export function hash33(input: string): number {
  let hash = 0
  for (let index = 0; index < input.length; index++) {
    hash = (hash << 5) + hash + input.charCodeAt(index)
  }
  return hash & 0x7fffffff
}

function extractCookie(setCookies: string[], name: string): string | null {
  for (const cookie of setCookies) {
    const match = new RegExp(`(?:^|[;,]\\s*)${name}=([^;]+)`).exec(cookie)
    if (match) return match[1]!
  }
  return null
}

export interface QqQrSession {
  token: string
  image: string
  expiresAt: number
}

export async function createQqQrSession(): Promise<QqQrSession> {
  if (!config.qqAuthEnabled) {
    throw new HttpError(403, 'QQ 登录已关闭', 'qq_disabled')
  }
  const stamp = `${Date.now()}${Math.floor(Math.random() * 100000)}`
  const url =
    `https://ssl.ptlogin2.qq.com/ptqrshow?appid=${PTLOGIN_APPID}&e=2&l=M&s=5&d=110&v=4&t=${stamp}` +
    `&daid=${PTLOGIN_DAID}&pt_3rd_aid=0`
  const response = await fetch(url, {
    headers: {
      'user-agent': PTLOGIN_UA,
      referer: PTLOGIN_REFERER,
      accept: 'image/png,image/*;q=0.8',
    },
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok)
    throw new HttpError(502, `QQ 登录服务返回 HTTP ${response.status}`, 'qq_upstream')
  const image = Buffer.from(await response.arrayBuffer())
  if (image.byteLength < 100) throw new HttpError(502, 'QQ 登录服务没有返回二维码', 'qq_upstream')
  const setCookies = response.headers.getSetCookie?.() ?? []
  const combined = response.headers.get('set-cookie')
  if (combined && setCookies.length === 0) setCookies.push(combined)
  const qrsig = extractCookie(setCookies, 'qrsig') ?? combined?.match(/qrsig=([^;]+)/)?.[1] ?? null
  if (!qrsig) throw new HttpError(502, 'QQ 登录服务没有下发扫码会话', 'qq_upstream')

  const now = Date.now()
  const token = randomBytes(24).toString('base64url')
  const expiresAt = now + 2 * 60 * 1000
  await db()
    .delete(loginAttempts)
    .where(lt(loginAttempts.expiresAt, now - 24 * 60 * 60 * 1000))
  await db()
    .insert(loginAttempts)
    .values({
      token,
      mode: 'qqqr',
      status: 'pending',
      qrsig,
      ptqrtoken: String(hash33(qrsig)),
      createdAt: now,
      expiresAt,
    })
  return { token, image: `data:image/png;base64,${image.toString('base64')}`, expiresAt }
}

export interface QqQrPollResult {
  status: 'pending' | 'scanned' | 'expired' | 'authorized'
  user?: AuthUser
  tokens?: SessionTokens
}

export async function pollQqQr(token: string): Promise<QqQrPollResult> {
  if (!config.qqAuthEnabled) {
    throw new HttpError(403, 'QQ 登录已关闭', 'qq_disabled')
  }
  const attempt = await getLoginAttempt(token)
  if (!attempt || attempt.mode !== 'qqqr') throw new HttpError(404, '二维码不存在', 'not_found')
  if (attempt.status === 'expired' || attempt.expired) return { status: 'expired' }

  const auth = getAuth()

  // 已经授权过：直接重发一次会话（轮询重试时不会卡住）
  if (attempt.status === 'authorized' && attempt.userId) {
    const user = await auth.userStore.findById(attempt.userId)
    if (user) {
      const tokens = await auth.sessions.createSession(sessionProfile(user))
      return { status: 'authorized', user: publicUser(user), tokens }
    }
  }

  if (!attempt.qrsig || !attempt.ptqrtoken) return { status: 'expired' }

  const params = new URLSearchParams({
    u1: PTLOGIN_U1,
    ptqrtoken: attempt.ptqrtoken,
    ptredirect: '0',
    h: '1',
    t: '1',
    g: '1',
    from_ui: '1',
    ptlang: '2052',
    action: `0-0-${Date.now()}${Math.floor(Math.random() * 1000)}`,
    js_ver: '10233',
    js_type: '1',
    login_sig: '',
    pt_uistyle: '40',
    aid: PTLOGIN_APPID,
    daid: PTLOGIN_DAID,
    has_onekey: '1',
  })
  const response = await fetch(`https://ssl.ptlogin2.qq.com/ptqrlogin?${params.toString()}`, {
    headers: {
      'user-agent': PTLOGIN_UA,
      referer: PTLOGIN_REFERER,
      cookie: `qrsig=${attempt.qrsig}`,
      accept: 'text/plain,*/*',
    },
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok)
    throw new HttpError(502, `QQ 登录服务返回 HTTP ${response.status}`, 'qq_upstream')
  const text = await response.text()
  const match = /ptuiCB\('(\d+)','[^']*','([^']*)'/.exec(text)
  const code = match?.[1] ?? ''
  const redirectUrl = match?.[2] ?? ''

  if (code === '65') {
    await db()
      .update(loginAttempts)
      .set({ status: 'expired' })
      .where(eq(loginAttempts.token, token))
    return { status: 'expired' }
  }
  if (code === '67') {
    await db()
      .update(loginAttempts)
      .set({ status: 'scanned', seenAt: Date.now() })
      .where(eq(loginAttempts.token, token))
    return { status: 'scanned' }
  }
  if (code !== '0') {
    return { status: 'pending' }
  }

  const uin = /[?&]uin=(\d+)/.exec(redirectUrl)?.[1]
  if (!uin) throw new HttpError(502, 'QQ 登录成功但未能读取账号标识', 'qq_uin')
  const user = await resolveQqUser({
    key: `qq:${uin}`,
    nickname: `QQ ${uin.slice(-4)}`,
    avatarUrl: `https://q1.qlogo.cn/g?b=qq&nk=${uin}&s=100`,
  })
  await db()
    .update(loginAttempts)
    .set({ status: 'authorized', userId: user.id, qqUin: uin, claimedAt: Date.now() })
    .where(eq(loginAttempts.token, token))
  const tokens = await auth.sessions.createSession(sessionProfile(user))
  return { status: 'authorized', user: publicUser(user), tokens }
}

/* ────────────────────────── QQ OAuth ────────────────────────── */

interface QqTokenResponse {
  access_token?: string
  expires_in?: number
  refresh_token?: string
  error?: number
  error_description?: string
}

interface QqMeResponse {
  client_id?: string
  openid?: string
  error?: number
  error_description?: string
}

interface QqUserInfo {
  ret?: number
  msg?: string
  nickname?: string
  figureurl_qq_1?: string
  figureurl_qq_2?: string
  figureurl_qq_3?: string
}

async function fetchQqJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'card-vault/0.1' },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new HttpError(502, `QQ 接口返回 HTTP ${res.status}`, 'qq_upstream')
  const text = await res.text()
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HttpError(502, `QQ 接口返回了非 JSON 内容: ${text.slice(0, 120)}`, 'qq_upstream')
  }
}

export function qqAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.qqAppId,
    redirect_uri: config.qqCallbackUrl,
    state,
    scope: 'get_user_info',
  })
  return `${QQ_AUTHORIZE}?${params.toString()}`
}

const QQ_AUTHORIZE = 'https://graph.qq.com/oauth2.0/authorize'
const QQ_TOKEN = 'https://graph.qq.com/oauth2.0/token'
const QQ_ME = 'https://graph.qq.com/oauth2.0/me'
const QQ_USER_INFO = 'https://graph.qq.com/user/get_user_info'

export async function exchangeQqCode(code: string): Promise<QqIdentity> {
  const tokenParams = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.qqAppId,
    client_secret: config.qqAppKey,
    code,
    redirect_uri: config.qqCallbackUrl,
    fmt: 'json',
  })
  const token = await fetchQqJson<QqTokenResponse>(`${QQ_TOKEN}?${tokenParams.toString()}`)
  if (!token.access_token) {
    throw new HttpError(502, token.error_description || 'QQ access_token 获取失败', 'qq_token')
  }
  const me = await fetchQqJson<QqMeResponse>(
    `${QQ_ME}?${new URLSearchParams({ access_token: token.access_token, fmt: 'json' }).toString()}`,
  )
  if (!me.openid)
    throw new HttpError(502, me.error_description || 'QQ openid 获取失败', 'qq_openid')

  let nickname = `QQ 藏家 ${me.openid.slice(-4)}`
  let avatarUrl: string | null = null
  try {
    const info = await fetchQqJson<QqUserInfo>(
      `${QQ_USER_INFO}?${new URLSearchParams({
        access_token: token.access_token,
        oauth_consumer_key: config.qqAppId,
        openid: me.openid,
      }).toString()}`,
    )
    if (info.ret === 0 && info.nickname) nickname = info.nickname.slice(0, 40)
    avatarUrl = info.figureurl_qq_3 ?? info.figureurl_qq_2 ?? info.figureurl_qq_1 ?? null
  } catch {
    // 头像/昵称拉取失败不阻断登录
  }
  return { key: me.openid, nickname, avatarUrl }
}

export async function cleanupExpiredRefreshTokens(): Promise<void> {
  await db()
    .delete(refreshTokens)
    .where(and(lt(refreshTokens.expiresAt, Date.now() - 24 * 60 * 60 * 1000)))
}
