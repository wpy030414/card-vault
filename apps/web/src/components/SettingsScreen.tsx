import { useEffect, useState } from 'react'
import type { User } from '@cardvault/shared/types'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { AccountSecurityPanel } from './AccountSecurityPanel'
import { IconChevronRight, IconCrop, IconLogout } from './icons'

interface SettingsScreenProps {
  user: User
  onUserUpdated: (user: User) => void
  onOpenCropPresets: () => void
  onLogout: () => void
  notify: (message: string, kind?: 'ok' | 'error') => void
}

/** 设置页：账号卡（头像、用户名、退出登录）、用户名与通行密钥、裁切模式入口 */
export function SettingsScreen({
  user,
  onUserUpdated,
  onOpenCropPresets,
  onLogout,
  notify,
}: SettingsScreenProps) {
  const [logoutConfirm, setLogoutConfirm] = useState(false)
  const [securityModalOpen, setSecurityModalOpen] = useState(false)

  return (
    <div className="settings-screen">
      <div className="settings-inner">
        <main className="settings-main">
          <h1 className="settings-title">设置</h1>

          <section
            className="settings-profile panel"
            aria-label="账号"
            data-glass-skip={securityModalOpen || logoutConfirm ? '' : undefined}
          >
            <UserAvatar user={user} />
            <div className="settings-profile-text">
              <strong>{user.username ?? user.nickname}</strong>
              <span>
                {user.username && user.nickname !== user.username ? user.nickname : 'QQ 账号'}
              </span>
            </div>
            <GlassButton
              material="tinted"
              size="md"
              icon={<IconLogout size={16} />}
              iconPosition="start"
              className="account-logout bg-white/70 text-danger"
              onClick={() => setLogoutConfirm(true)}
            >
              退出登录
            </GlassButton>
          </section>

          <AccountSecurityPanel
            onUserUpdated={onUserUpdated}
            onModalOpenChange={setSecurityModalOpen}
            notify={notify}
          />

          <section className="settings-section" aria-label="其他设置">
            <div className="settings-list panel">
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

      <GlassDialog alert dismissible={false} open={logoutConfirm} onOpenChange={setLogoutConfirm}>
        <GlassDialogContent>
          <GlassDialogTitle>要退出登录吗？</GlassDialogTitle>
          <GlassDialogDescription>
            退出后需要重新扫码或用通行密钥登录才能回来，匣里的卡片不会有任何变化。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose className="dialog-cancel-btn">取消</GlassDialogClose>
            <GlassDialogClose variant="solid" className="dialog-primary" onClick={onLogout}>
              退出登录
            </GlassDialogClose>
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
