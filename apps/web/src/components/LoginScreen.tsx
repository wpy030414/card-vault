import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser'
import { api } from '../api'
import type { AuthConfig, User } from '@cardvault/shared/types'
import { GlassButton, GlassCard, GlassTabs } from '@/components/liquid-glass'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { IconFingerprint, IconQQ, IconUser } from './icons'

type Phase = 'loading' | 'ready' | 'scanned' | 'expired' | 'error'
type Method = 'qq' | 'password' | 'passkey'

const DUST = [
  { left: '12%', top: '22%', dur: '13s', delay: '0s', drift: '28px' },
  { left: '24%', top: '68%', dur: '16s', delay: '1.8s', drift: '-36px' },
  { left: '38%', top: '12%', dur: '11s', delay: '0.6s', drift: '18px' },
  { left: '57%', top: '78%', dur: '14s', delay: '2.4s', drift: '42px' },
  { left: '68%', top: '28%', dur: '17s', delay: '1.2s', drift: '-24px' },
  { left: '79%', top: '62%', dur: '12s', delay: '3.1s', drift: '32px' },
  { left: '88%', top: '16%', dur: '15s', delay: '0.9s', drift: '-18px' },
  { left: '46%', top: '52%', dur: '19s', delay: '2.8s', drift: '24px' },
  { left: '8%', top: '48%', dur: '14s', delay: '3.8s', drift: '36px' },
]

const METHOD_META: Record<Method, { label: string; title: string; icon: typeof IconQQ }> = {
  qq: { label: 'QQ', title: '使用 QQ 登录 CardVault', icon: IconQQ },
  password: { label: '账密', title: '使用账密登录 CardVault', icon: IconUser },
  passkey: { label: '通行密钥', title: '使用通行密钥登录 CardVault', icon: IconFingerprint },
}

export function LoginScreen({
  onAuthed,
  notice,
}: {
  onAuthed: (user: User) => void
  notice: string | null
}) {
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [configError, setConfigError] = useState('')

  useEffect(() => {
    let alive = true
    api
      .authConfig()
      .then((value) => {
        if (alive) setConfig(value)
      })
      .catch((error: unknown) => {
        if (alive) setConfigError(error instanceof Error ? error.message : '无法连接服务端')
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <main className="login-scene">
      <div className="login-dust" aria-hidden="true">
        {DUST.map((item, index) => (
          <span
            key={index}
            style={
              {
                left: item.left,
                top: item.top,
                '--dur': item.dur,
                '--delay': item.delay,
                '--drift': item.drift,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="login-single">
        <GlassCard className="qr-card relative rounded-[32px] px-7 pt-8 pb-6" tint={0.86}>
          {configError ? (
            <>
              <div className="qr-card-head">
                <span className="qr-mark" aria-hidden="true">
                  <IconQQ size={18} />
                </span>
                <h1 className="qr-title">匣门暂未开启</h1>
              </div>
              <p className="qr-notice">{configError}，请确认 API 服务已启动。</p>
            </>
          ) : config ? (
            <LoginPanel config={config} onAuthed={onAuthed} notice={notice} />
          ) : (
            <div className="qr-card-loading">
              <span className="spinner" />
              <span className="qr-status-text">正在连接登录服务…</span>
            </div>
          )}
        </GlassCard>
      </div>
    </main>
  )
}

function LoginPanel({
  config,
  onAuthed,
  notice,
}: {
  config: AuthConfig
  onAuthed: (user: User) => void
  notice: string | null
}) {
  const methods = useMemo(() => {
    const list: Method[] = []
    if (config.qqEnabled) list.push('qq')
    if (config.passwordEnabled) list.push('password')
    if (config.passkeyEnabled) list.push('passkey')
    return list
  }, [config])
  const [method, setMethod] = useState<Method>(() => methods[0] ?? 'qq')
  const [devBusy, setDevBusy] = useState(false)
  const [devError, setDevError] = useState('')

  const active = methods.includes(method) ? method : (methods[0] ?? 'qq')
  const meta = METHOD_META[active]
  const Icon = meta.icon

  const devLogin = async () => {
    setDevBusy(true)
    setDevError('')
    try {
      const { user } = await api.devLogin()
      onAuthed(user)
    } catch (error) {
      setDevError(error instanceof Error ? error.message : '开发登录失败')
      setDevBusy(false)
    }
  }

  if (methods.length === 0) {
    return (
      <>
        {config.devAuth ? <span className="qr-dev-badge">DEV 本地模式</span> : null}
        <div className="qr-card-head">
          <span className="qr-mark" aria-hidden="true">
            <IconQQ size={18} />
          </span>
          <h1 className="qr-title">匣门暂未开启</h1>
        </div>
        <p className="qr-notice">服务端尚未开启任何登录方式，请检查认证配置。</p>
        {config.devAuth ? (
          <div className="qr-actions">
            <GlassButton
              material="tinted"
              size="md"
              className="w-full bg-white/70 text-ink"
              disabled={devBusy}
              onClick={() => void devLogin()}
            >
              {devBusy ? '正在开启…' : '开发模式直接进入'}
            </GlassButton>
          </div>
        ) : null}
        {notice || devError ? <p className="qr-notice">{notice ?? devError}</p> : null}
      </>
    )
  }

  return (
    <>
      {config.devAuth ? <span className="qr-dev-badge">DEV 本地模式</span> : null}
      <div className="qr-card-head">
        <span className="qr-mark" aria-hidden="true">
          <Icon size={18} />
        </span>
        <h1 className="qr-title">{meta.title}</h1>
      </div>

      {methods.length > 1 ? (
        <div className="login-methods">
          <GlassTabs
            aria-label="登录方式"
            size="md"
            value={active}
            onValueChange={(next) => setMethod(next)}
            options={methods.map((value) => ({ value, label: METHOD_META[value].label }))}
            highlightClassName="bg-white"
          />
        </div>
      ) : null}

      {active === 'qq' ? <QqQrPanel onAuthed={onAuthed} /> : null}
      {active === 'password' ? (
        <PasswordPanel allowRegister={config.allowRegister} onAuthed={onAuthed} />
      ) : null}
      {active === 'passkey' ? <PasskeyPanel onAuthed={onAuthed} /> : null}

      {config.devAuth ? (
        <div className="qr-actions">
          <GlassButton
            material="tinted"
            size="md"
            className="w-full bg-white/70 text-ink"
            disabled={devBusy}
            onClick={() => void devLogin()}
          >
            {devBusy ? '正在开启…' : '开发模式直接进入'}
          </GlassButton>
        </div>
      ) : null}

      {notice || devError ? <p className="qr-notice">{notice ?? devError}</p> : null}
    </>
  )
}

function QqQrPanel({ onAuthed }: { onAuthed: (user: User) => void }) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [qr, setQr] = useState<{ token: string; image: string; expiresAt: number } | null>(null)
  const [message, setMessage] = useState('')
  const onAuthedRef = useRef(onAuthed)
  onAuthedRef.current = onAuthed

  const start = useCallback(async () => {
    setPhase('loading')
    setMessage('')
    setQr(null)
    try {
      const result = await api.createQqQr()
      setQr(result)
      setPhase('ready')
    } catch (error) {
      setPhase('error')
      setMessage(error instanceof Error ? error.message : '二维码获取失败')
    }
  }, [])

  useEffect(() => {
    void start()
  }, [start])

  // 桌面端直接向自己的服务端轮询；服务端拿着 qrsig 去问腾讯
  useEffect(() => {
    if (!qr) return
    let cancelled = false
    let inFlight = false
    let timer: number | undefined
    const poll = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const result = await api.pollQqQr(qr.token)
        if (cancelled) return
        if (result.status === 'authorized' && result.user) {
          if (timer) window.clearInterval(timer)
          onAuthedRef.current(result.user)
          return
        }
        if (result.status === 'expired') {
          if (timer) window.clearInterval(timer)
          setPhase('expired')
          return
        }
        if (result.status === 'scanned') {
          setPhase('scanned')
        } else {
          setPhase((current) => (current === 'scanned' ? current : 'ready'))
        }
      } catch {
        // 网络抖动时保持当前状态，下一轮继续
      } finally {
        inFlight = false
      }
    }
    void poll()
    timer = window.setInterval(poll, 1600)
    return () => {
      cancelled = true
      if (timer) window.clearInterval(timer)
    }
  }, [qr])

  // 腾讯二维码约两分钟有效，本地也做一次兜底
  useEffect(() => {
    if (!qr) return
    const remaining = Math.max(0, qr.expiresAt - Date.now())
    const timer = window.setTimeout(() => setPhase('expired'), remaining)
    return () => window.clearTimeout(timer)
  }, [qr])

  const statusText =
    phase === 'loading'
      ? '正在向腾讯 QQ 取码…'
      : phase === 'scanned'
        ? '已扫码，请在手机上确认登录'
        : phase === 'expired'
          ? '二维码已过期，请刷新'
          : phase === 'error'
            ? message || '二维码获取失败'
            : '等待手机 QQ 扫码…'

  const tone = phase === 'error' || phase === 'expired' ? 'error' : 'pending'

  return (
    <>
      <div className={`qr-frame${phase === 'loading' ? ' is-busy' : ''}`}>
        {qr ? (
          <img className="qq-qr-image" src={qr.image} alt="QQ 登录二维码" draggable={false} />
        ) : null}
        {phase === 'loading' ? <span className="qr-skeleton">正在向 QQ 取码…</span> : null}
        {phase !== 'loading' && phase !== 'expired' && phase !== 'error' ? (
          <span className="qr-scanline" aria-hidden="true" />
        ) : null}
      </div>

      <div className="qr-status" data-tone={tone}>
        <span className="status-dot" aria-hidden="true" />
        <span>{statusText}</span>
      </div>

      {phase === 'expired' || phase === 'error' ? (
        <div className="qr-actions">
          <GlassButton
            material="tinted"
            size="md"
            className="w-full bg-rose-deep text-white"
            onClick={() => void start()}
          >
            刷新二维码
          </GlassButton>
        </div>
      ) : null}
    </>
  )
}

function PasswordPanel({
  allowRegister,
  onAuthed,
}: {
  allowRegister: boolean
  onAuthed: (user: User) => void
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    const name = username.trim()
    if (!name) {
      setError('请填写用户名')
      return
    }
    if (!password) {
      setError('请填写密码')
      return
    }
    if (mode === 'register' && password.length < 8) {
      setError('密码至少 8 位')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (mode === 'register') {
        await api.passwordRegister({ username: name, password, nickname: name })
      } else {
        await api.passwordLogin({ username: name, password })
      }
      const { user } = await api.me()
      onAuthed(user)
    } catch (err) {
      setError(err instanceof Error ? err.message : mode === 'register' ? '注册失败' : '登录失败')
      setBusy(false)
    }
  }

  return (
    <form className="login-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="login-username">用户名</label>
        <GlassInput
          id="login-username"
          value={username}
          maxLength={40}
          autoComplete="username"
          size="lg"
          material="tinted"
          className="w-full bg-white/70 text-ink"
          clearLabel="清空"
          onValueChange={(next) => {
            setUsername(next)
            setError('')
          }}
        />
      </div>
      <div className="field">
        <label htmlFor="login-password">密码</label>
        <GlassInput
          id="login-password"
          type="password"
          value={password}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          size="lg"
          material="tinted"
          className="w-full bg-white/70 text-ink"
          clearable={false}
          onValueChange={(next) => {
            setPassword(next)
            setError('')
          }}
        />
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <GlassButton
        material="tinted"
        size="lg"
        type="submit"
        className="login-submit bg-rose-deep text-white"
        disabled={busy}
      >
        {busy
          ? mode === 'register'
            ? '正在注册…'
            : '正在登录…'
          : mode === 'register'
            ? '注册并进入'
            : '登录'}
      </GlassButton>
      {allowRegister ? (
        <button
          type="button"
          className="login-mode-switch"
          onClick={() => {
            setMode((current) => (current === 'login' ? 'register' : 'login'))
            setError('')
          }}
        >
          {mode === 'login' ? '还没有账号？注册新账号' : '已有账号？返回登录'}
        </button>
      ) : null}
    </form>
  )
}

function PasskeyPanel({ onAuthed }: { onAuthed: (user: User) => void }) {
  const supported = useMemo(() => browserSupportsWebAuthn(), [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const login = async () => {
    if (busy || !supported) return
    setBusy(true)
    setError('')
    try {
      const { challengeKey, ...options } = await api.webauthnAuthOptions()
      const response = await startAuthentication({
        optionsJSON: options as unknown as Parameters<typeof startAuthentication>[0]['optionsJSON'],
      })
      await api.webauthnAuthVerify({ response, challengeKey })
      const { user } = await api.me()
      onAuthed(user)
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('没有找到可用的通行密钥，或验证被取消')
      } else {
        setError(err instanceof Error ? err.message : '通行密钥登录失败')
      }
      setBusy(false)
    }
  }

  return (
    <div className="passkey-panel">
      <p className="passkey-lead">使用此设备上的指纹、面容或安全密钥进入收藏匣。</p>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <GlassButton
        material="tinted"
        size="lg"
        className="login-submit bg-rose-deep text-white"
        disabled={busy || !supported}
        onClick={() => void login()}
      >
        {busy ? '正在验证…' : '使用通行密钥登录'}
      </GlassButton>
      {!supported ? <p className="passkey-hint">当前浏览器不支持通行密钥。</p> : null}
    </div>
  )
}
