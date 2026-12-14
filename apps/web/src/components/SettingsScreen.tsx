import { useEffect, useRef, useState } from 'react'
import type { User } from '@cardvault/shared/types'
import { api } from '../api'
import { prepareAvatar } from '../lib/image'
import type { ThemeMode } from '../lib/theme'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { AccountSecurityPanel } from './AccountSecurityPanel'
import { IconChevronRight, IconCrop, IconEdit, IconImage, IconLogout, IconTheme } from './icons'

interface SettingsScreenProps {
  user: User
  onUserUpdated: (user: User) => void
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode) => void
  onOpenCropPresets: () => void
  onLogout: () => void
  notify: (message: string, kind?: 'ok' | 'error') => void
}

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

/** 设置页：账号卡（头像、用户名、编辑/退出图标按钮）、通行密钥、功能（主题、裁切模式） */
export function SettingsScreen({
  user,
  onUserUpdated,
  themeMode,
  onThemeModeChange,
  onOpenCropPresets,
  onLogout,
  notify,
}: SettingsScreenProps) {
  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const [securityModalOpen, setSecurityModalOpen] = useState(false)
  const [usernameOpen, setUsernameOpen] = useState(false)
  const [usernameValue, setUsernameValue] = useState('')
  const [usernameError, setUsernameError] = useState('')
  const [usernameBusy, setUsernameBusy] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const displayName = user.username ?? user.nickname

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || avatarBusy) return
    setAvatarBusy(true)
    try {
      const avatar = await prepareAvatar(file)
      const { user: updated } = await api.updateAvatar(avatar)
      onUserUpdated(updated)
      notify('头像已更新')
    } catch (error) {
      notify(error instanceof Error ? error.message : '头像更新失败', 'error')
    } finally {
      setAvatarBusy(false)
    }
  }

  const openUsername = () => {
    setUsernameValue(user.username ?? '')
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
      setUsernameOpen(false)
      notify('用户名已保存')
    } catch (error) {
      setUsernameError(error instanceof Error ? error.message : '保存失败')
    } finally {
      setUsernameBusy(false)
    }
  }

  return (
    <div className="settings-screen">
      <div className="settings-inner">
        <main className="settings-main">
          <h1 className="settings-title">设置</h1>

          <section
            className="settings-profile panel"
            aria-label="账号"
            data-glass-skip={securityModalOpen || logoutConfirm || usernameOpen ? '' : undefined}
          >
            <button
              type="button"
              className={`settings-avatar-btn${avatarBusy ? ' is-busy' : ''}`}
              onClick={() => avatarInputRef.current?.click()}
              disabled={avatarBusy}
              aria-label="更换头像"
              aria-busy={avatarBusy}
              title="更换头像"
            >
              <UserAvatar user={user} />
              <span className="settings-avatar-badge" aria-hidden="true">
                <IconImage size={11} />
              </span>
            </button>
            <input
              ref={avatarInputRef}
              className="visually-hidden"
              type="file"
              accept="image/*"
              tabIndex={-1}
              onChange={(event) => void handleAvatarChange(event)}
            />
            <strong className="settings-username" title={displayName}>
              {displayName}
            </strong>
            <div className="settings-profile-actions">
              <GlassButton
                material="tinted"
                size="md"
                className="profile-icon-btn w-10 !px-0 bg-white/70 text-ink"
                onClick={openUsername}
                aria-label={user.username ? '修改用户名' : '设置用户名'}
                title={user.username ? '修改用户名' : '设置用户名'}
              >
                <IconEdit size={16} />
              </GlassButton>
              <GlassButton
                material="tinted"
                size="md"
                className="profile-icon-btn w-10 !px-0 bg-white/70 text-danger"
                onClick={() => setLogoutConfirm(true)}
                aria-label="退出登录"
                title="退出登录"
              >
                <IconLogout size={16} />
              </GlassButton>
            </div>
          </section>

          <AccountSecurityPanel onModalOpenChange={setSecurityModalOpen} notify={notify} />

          <section className="settings-section" aria-label="功能">
            <h2 className="settings-section-title">功能</h2>
            <div className="settings-list panel">
              <div className="settings-row settings-row-static settings-theme-row">
                <span className="settings-row-icon" aria-hidden="true">
                  <IconTheme size={18} />
                </span>
                <span className="settings-row-text">
                  <strong>主题</strong>
                </span>
                <GlassTabs
                  aria-label="主题"
                  size="md"
                  value={themeMode}
                  onValueChange={onThemeModeChange}
                  options={THEME_OPTIONS}
                  highlightClassName="bg-white dark:bg-white/15"
                  className="theme-tabs"
                />
              </div>
              <div className="settings-divider" aria-hidden="true" />
              <button type="button" className="settings-row" onClick={onOpenCropPresets}>
                <span className="settings-row-icon" aria-hidden="true">
                  <IconCrop size={18} />
                </span>
                <span className="settings-row-text">
                  <strong>自定义裁切模式</strong>
                  <em>同一拍摄位置一键套用四角落点</em>
                </span>
                <span className="settings-row-chevron" aria-hidden="true">
                  <IconChevronRight size={16} />
                </span>
              </button>
            </div>
          </section>
        </main>
      </div>

      <GlassDialog
        open={usernameOpen}
        dismissible={false}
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
              <button
                type="button"
                className="dialog-cancel-btn"
                onClick={() => setUsernameOpen(false)}
              >
                取消
              </button>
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

      <GlassDialog dismissible={false} open={logoutConfirm} onOpenChange={setLogoutConfirm}>
        <GlassDialogContent>
          <GlassDialogTitle>要退出登录吗？</GlassDialogTitle>
          <GlassDialogDescription>
            退出后需要重新扫码或用通行密钥登录才能回来，匣里的卡片不会有任何变化。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <button
              type="button"
              className="dialog-cancel-btn"
              onClick={() => setLogoutConfirm(false)}
            >
              取消
            </button>
            <GlassButton
              material="tinted"
              size="lg"
              className="dialog-primary bg-rose-deep text-white"
              onClick={onLogout}
            >
              退出登录
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}

function UserAvatar({ user }: { user: User }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [user.avatarUrl])
  if (user.avatarUrl && !failed) {
    return (
      <span className="user-avatar settings-avatar">
        <img
          src={user.avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      </span>
    )
  }
  return (
    <span className="user-avatar settings-avatar" aria-hidden="true">
      {Array.from(user.nickname)[0] ?? 'C'}
    </span>
  )
}
