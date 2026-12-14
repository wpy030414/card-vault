import { useCallback, useEffect, useState } from 'react'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import type { AccountSecurity, AuthConfig, PasskeyCredential, User } from '@cardvault/shared/types'
import { api } from '../api'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { IconEdit, IconFingerprint, IconKey, IconLogout, IconTrash, IconUser } from './icons'

interface AccountSecurityPanelProps {
  onUserUpdated: (user: User) => void
  onRequestLogout: () => void
  notify: (message: string, kind?: 'ok' | 'error') => void
}

function formatSavedAt(timestamp: number): string {
  const date = new Date(timestamp)
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

function passkeyMeta(passkey: PasskeyCredential): string {
  if (passkey.lastUsedAt) return `上次使用 ${formatSavedAt(passkey.lastUsedAt)}`
  return `添加于 ${formatSavedAt(passkey.createdAt)}`
}

/** 设置页的登录与安全：配置用户名、密码，管理通行密钥 */
export function AccountSecurityPanel({
  onUserUpdated,
  onRequestLogout,
  notify,
}: AccountSecurityPanelProps) {
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [security, setSecurity] = useState<AccountSecurity | null>(null)
  const [passkeys, setPasskeys] = useState<PasskeyCredential[]>([])
  const [loadError, setLoadError] = useState('')
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [passkeyError, setPasskeyError] = useState('')

  const [usernameOpen, setUsernameOpen] = useState(false)
  const [usernameValue, setUsernameValue] = useState('')
  const [usernameError, setUsernameError] = useState('')
  const [usernameBusy, setUsernameBusy] = useState(false)

  const [passwordOpen, setPasswordOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)

  const [renameTarget, setRenameTarget] = useState<PasskeyCredential | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameError, setRenameError] = useState('')
  const [renameBusy, setRenameBusy] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<PasskeyCredential | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    try {
      const [cfg, sec] = await Promise.all([api.authConfig(), api.accountSecurity()])
      setConfig(cfg)
      setSecurity(sec)
      if (cfg.passkeyEnabled) {
        const result = await api.webauthnCredentials()
        setPasskeys(result.credentials)
      } else {
        setPasskeys([])
      }
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '账号安全信息读取失败')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openUsername = () => {
    setUsernameValue(security?.username ?? '')
    setUsernameError('')
    setUsernameOpen(true)
  }

  const saveUsername = async (event: React.FormEvent) => {
    event.preventDefault()
    if (usernameBusy) return
    const value = usernameValue.trim()
    if (!value) {
      setUsernameError('请填写用户名')
      return
    }
    setUsernameBusy(true)
    setUsernameError('')
    try {
      const { user: updated } = await api.updateUsername(value)
      onUserUpdated(updated)
      setSecurity((prev) => (prev ? { ...prev, username: updated.username } : prev))
      setUsernameOpen(false)
      notify('用户名已保存')
    } catch (error) {
      setUsernameError(error instanceof Error ? error.message : '保存失败')
    } finally {
      setUsernameBusy(false)
    }
  }

  const openPassword = () => {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setPasswordError('')
    setPasswordOpen(true)
  }

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (passwordBusy) return
    const hasPassword = Boolean(security?.hasPassword)
    if (hasPassword && !currentPassword) {
      setPasswordError('请填写当前密码')
      return
    }
    if (newPassword.length < 8) {
      setPasswordError('新密码至少 8 位')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('两次输入的新密码不一致')
      return
    }
    setPasswordBusy(true)
    setPasswordError('')
    try {
      await api.setPassword({
        ...(hasPassword ? { currentPassword } : {}),
        newPassword,
      })
      setSecurity((prev) => (prev ? { ...prev, hasPassword: true } : prev))
      setPasswordOpen(false)
      notify(hasPassword ? '密码已修改' : '密码已设置')
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : '保存失败')
    } finally {
      setPasswordBusy(false)
    }
  }

  const addPasskey = async () => {
    if (passkeyBusy) return
    if (!browserSupportsWebAuthn()) {
      setPasskeyError('当前浏览器不支持通行密钥')
      return
    }
    setPasskeyBusy(true)
    setPasskeyError('')
    try {
      const { challengeKey, ...options } = await api.webauthnRegisterOptions()
      const response = await startRegistration({
        optionsJSON: options as unknown as Parameters<typeof startRegistration>[0]['optionsJSON'],
      })
      const displayName = `通行密钥 ${passkeys.length + 1}`
      await api.webauthnRegisterVerify({ response, challengeKey, displayName })
      const result = await api.webauthnCredentials()
      setPasskeys(result.credentials)
      notify('已添加通行密钥')
    } catch (error) {
      if (error instanceof Error && error.name === 'NotAllowedError') {
        setPasskeyError('已取消添加通行密钥')
      } else {
        setPasskeyError(error instanceof Error ? error.message : '添加通行密钥失败')
      }
    } finally {
      setPasskeyBusy(false)
    }
  }

  const openRename = (passkey: PasskeyCredential) => {
    setRenameTarget(passkey)
    setRenameValue(passkey.displayName ?? '')
    setRenameError('')
  }

  const saveRename = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!renameTarget || renameBusy) return
    const value = renameValue.trim()
    if (!value) {
      setRenameError('请填写名称')
      return
    }
    setRenameBusy(true)
    setRenameError('')
    try {
      await api.webauthnRename(renameTarget.id, value)
      const result = await api.webauthnCredentials()
      setPasskeys(result.credentials)
      setRenameTarget(null)
      notify('通行密钥已重命名')
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : '保存失败')
    } finally {
      setRenameBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      await api.webauthnDelete(deleteTarget.id)
      const result = await api.webauthnCredentials()
      setPasskeys(result.credentials)
      notify('已删除通行密钥')
    } catch (error) {
      notify(error instanceof Error ? error.message : '删除失败', 'error')
      throw error
    } finally {
      setDeleting(false)
    }
  }

  const logoutRow = (
    <button type="button" className="settings-row is-danger" onClick={onRequestLogout}>
      <span className="settings-row-icon" aria-hidden="true">
        <IconLogout size={18} />
      </span>
      <span className="settings-row-text">
        <strong>退出登录</strong>
      </span>
    </button>
  )

  if (loadError) {
    return (
      <section className="settings-section" aria-label="登录与安全">
        <h2 className="settings-section-title">登录与安全</h2>
        <div className="settings-list panel">
          <p className="security-error" role="alert">
            {loadError}
          </p>
          <div className="settings-divider" aria-hidden="true" />
          {logoutRow}
        </div>
      </section>
    )
  }

  if (!config || !security || (!config.passwordEnabled && !config.passkeyEnabled)) {
    return (
      <section className="settings-section" aria-label="登录与安全">
        <h2 className="settings-section-title">登录与安全</h2>
        <div className="settings-list panel">{logoutRow}</div>
      </section>
    )
  }

  const canSetPassword = Boolean(security.username)

  return (
    <section className="settings-section" aria-label="登录与安全">
      <h2 className="settings-section-title">登录与安全</h2>
      <div className="settings-list panel">
        {config.passwordEnabled ? (
          <>
            <div className="settings-row settings-row-static">
              <span className="settings-row-icon" aria-hidden="true">
                <IconUser size={18} />
              </span>
              <span className="settings-row-text">
                <strong>用户名</strong>
                <em>{security.username ?? '未设置，设置后可用账密登录'}</em>
              </span>
              <GlassButton
                material="tinted"
                size="md"
                className="security-action bg-white/70 text-ink"
                onClick={openUsername}
                aria-label={security.username ? '修改用户名' : '设置用户名'}
              >
                {security.username ? '修改' : '设置'}
              </GlassButton>
            </div>
            <div className="settings-divider" aria-hidden="true" />
            <div className="settings-row settings-row-static">
              <span className="settings-row-icon" aria-hidden="true">
                <IconKey size={18} />
              </span>
              <span className="settings-row-text">
                <strong>密码</strong>
                <em>
                  {!canSetPassword
                    ? '先设置用户名，再用账密登录'
                    : security.hasPassword
                      ? '已设置，可用于账密登录'
                      : '未设置'}
                </em>
              </span>
              <GlassButton
                material="tinted"
                size="md"
                className="security-action bg-white/70 text-ink"
                onClick={openPassword}
                disabled={!canSetPassword}
                aria-label={security.hasPassword ? '修改密码' : '设置密码'}
              >
                {security.hasPassword ? '修改' : '设置'}
              </GlassButton>
            </div>
          </>
        ) : null}

        {config.passkeyEnabled ? (
          <>
            {config.passwordEnabled ? (
              <div className="settings-divider" aria-hidden="true" />
            ) : null}
            <div className="settings-row settings-row-static">
              <span className="settings-row-icon" aria-hidden="true">
                <IconFingerprint size={18} />
              </span>
              <span className="settings-row-text">
                <strong>通行密钥</strong>
                <em>
                  {passkeys.length > 0
                    ? `已添加 ${passkeys.length} 枚，可用指纹、面容或安全密钥登录`
                    : '使用指纹、面容或安全密钥登录'}
                </em>
              </span>
              <GlassButton
                material="tinted"
                size="md"
                className="security-action bg-white/70 text-ink"
                onClick={() => void addPasskey()}
                disabled={passkeyBusy}
                aria-label="添加通行密钥"
              >
                {passkeyBusy ? '等待验证…' : '添加'}
              </GlassButton>
            </div>
            {passkeyError ? (
              <p className="field-error security-error" role="alert">
                {passkeyError}
              </p>
            ) : null}
            {passkeys.length > 0 ? (
              <div className="passkey-list">
                {passkeys.map((passkey) => {
                  const label = passkey.displayName || '未命名通行密钥'
                  return (
                    <div className="passkey-item" key={passkey.id}>
                      <span className="passkey-item-icon" aria-hidden="true">
                        <IconFingerprint size={16} />
                      </span>
                      <span className="passkey-item-text">
                        <strong>{label}</strong>
                        <em>{passkeyMeta(passkey)}</em>
                      </span>
                      <GlassButton
                        material="tinted"
                        size="md"
                        className="security-icon-btn w-9 !px-0 bg-white/65 text-ink"
                        onClick={() => openRename(passkey)}
                        aria-label={`重命名通行密钥 ${label}`}
                        title="重命名"
                      >
                        <IconEdit size={14} />
                      </GlassButton>
                      <GlassButton
                        material="tinted"
                        size="md"
                        className="security-icon-btn w-9 !px-0 bg-white/65 text-danger"
                        onClick={() => setDeleteTarget(passkey)}
                        aria-label={`删除通行密钥 ${label}`}
                        title="删除"
                      >
                        <IconTrash size={14} />
                      </GlassButton>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </>
        ) : null}
        <div className="settings-divider" aria-hidden="true" />
        {logoutRow}
      </div>

      <GlassDialog
        open={usernameOpen}
        onOpenChange={(open) => {
          if (!open && !usernameBusy) setUsernameOpen(false)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>设置用户名</GlassDialogTitle>
          <form className="security-dialog-form" onSubmit={saveUsername}>
            <div className="field">
              <label htmlFor="account-username">用户名</label>
              <GlassInput
                id="account-username"
                value={usernameValue}
                maxLength={40}
                autoComplete="username"
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearLabel="清空"
                onValueChange={(next) => {
                  setUsernameValue(next)
                  setUsernameError('')
                }}
              />
            </div>
            {usernameError ? (
              <p className="field-error" role="alert">
                {usernameError}
              </p>
            ) : null}
            <GlassDialogFooter>
              <GlassButton
                material="tinted"
                size="lg"
                className="bg-white/70 text-ink"
                onClick={() => setUsernameOpen(false)}
              >
                取消
              </GlassButton>
              <GlassButton
                material="tinted"
                size="lg"
                type="submit"
                className="dialog-primary bg-rose-deep text-white"
                disabled={usernameBusy}
              >
                {usernameBusy ? '保存中…' : '保存'}
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog
        open={passwordOpen}
        onOpenChange={(open) => {
          if (!open && !passwordBusy) setPasswordOpen(false)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>{security.hasPassword ? '修改密码' : '设置密码'}</GlassDialogTitle>
          <form className="security-dialog-form" onSubmit={savePassword}>
            {security.hasPassword ? (
              <div className="field">
                <label htmlFor="account-password-current">当前密码</label>
                <GlassInput
                  id="account-password-current"
                  type="password"
                  value={currentPassword}
                  autoComplete="current-password"
                  size="lg"
                  material="tinted"
                  className="w-full bg-white/70 text-ink"
                  clearable={false}
                  onValueChange={(next) => {
                    setCurrentPassword(next)
                    setPasswordError('')
                  }}
                />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="account-password-new">新密码</label>
              <GlassInput
                id="account-password-new"
                type="password"
                value={newPassword}
                autoComplete="new-password"
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearable={false}
                onValueChange={(next) => {
                  setNewPassword(next)
                  setPasswordError('')
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="account-password-confirm">确认新密码</label>
              <GlassInput
                id="account-password-confirm"
                type="password"
                value={confirmPassword}
                autoComplete="new-password"
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearable={false}
                onValueChange={(next) => {
                  setConfirmPassword(next)
                  setPasswordError('')
                }}
              />
            </div>
            {passwordError ? (
              <p className="field-error" role="alert">
                {passwordError}
              </p>
            ) : null}
            <GlassDialogFooter>
              <GlassButton
                material="tinted"
                size="lg"
                className="bg-white/70 text-ink"
                onClick={() => setPasswordOpen(false)}
              >
                取消
              </GlassButton>
              <GlassButton
                material="tinted"
                size="lg"
                type="submit"
                className="dialog-primary bg-rose-deep text-white"
                disabled={passwordBusy}
              >
                {passwordBusy ? '保存中…' : '保存'}
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open && !renameBusy) setRenameTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>重命名通行密钥</GlassDialogTitle>
          <form className="security-dialog-form" onSubmit={saveRename}>
            <div className="field">
              <label htmlFor="account-passkey-name">名称</label>
              <GlassInput
                id="account-passkey-name"
                value={renameValue}
                maxLength={40}
                autoComplete="off"
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearLabel="清空"
                onValueChange={(next) => {
                  setRenameValue(next)
                  setRenameError('')
                }}
              />
            </div>
            {renameError ? (
              <p className="field-error" role="alert">
                {renameError}
              </p>
            ) : null}
            <GlassDialogFooter>
              <GlassButton
                material="tinted"
                size="lg"
                className="bg-white/70 text-ink"
                onClick={() => setRenameTarget(null)}
              >
                取消
              </GlassButton>
              <GlassButton
                material="tinted"
                size="lg"
                type="submit"
                className="dialog-primary bg-rose-deep text-white"
                disabled={renameBusy}
              >
                {renameBusy ? '保存中…' : '保存'}
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog
        alert
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>删除这枚通行密钥？</GlassDialogTitle>
          <GlassDialogDescription>
            「{deleteTarget?.displayName || '未命名通行密钥'}」删除后将无法再用它登录。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>取消</GlassDialogClose>
            <GlassDialogClose
              variant="solid"
              className="dialog-primary"
              disabled={deleting}
              action={() => confirmDelete()}
            >
              {deleting ? '删除中…' : '确认删除'}
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </section>
  )
}
