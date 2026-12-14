import { useEffect, useState } from 'react'
import type { User } from '@cardvault/shared/types'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { IconChevronRight, IconCrop, IconLogout, IconVault } from './icons'

interface SettingsScreenProps {
  user: User
  onOpenCropPresets: () => void
  onLogout: () => void
}

/** 设置页：承接头像与「收藏匣」里的裁切模式、退出登录 */
export function SettingsScreen({ user, onOpenCropPresets, onLogout }: SettingsScreenProps) {
  const [logoutConfirm, setLogoutConfirm] = useState(false)

  return (
    <div className="settings-screen">
      <div className="settings-inner">
        <header className="settings-head">
          <div className="vault-brand">
            <span className="vault-brand-mark" aria-hidden="true">
              <IconVault size={19} />
            </span>
            <span className="vault-brand-name">CardVault</span>
          </div>
        </header>

        <main className="settings-main">
          <h1 className="settings-title">设置</h1>

          <section className="settings-profile panel" aria-label="账号">
            <UserAvatar user={user} />
            <div className="settings-profile-text">
              <strong>{user.nickname}</strong>
              <span>QQ 账号</span>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-vault-heading">
            <h2 id="settings-vault-heading" className="settings-section-title">
              收藏匣
            </h2>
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
              <div className="settings-divider" aria-hidden="true" />
              <button
                type="button"
                className="settings-row is-danger"
                onClick={() => setLogoutConfirm(true)}
              >
                <span className="settings-row-icon" aria-hidden="true">
                  <IconLogout size={18} />
                </span>
                <span className="settings-row-text">
                  <strong>退出登录</strong>
                </span>
              </button>
            </div>
          </section>
        </main>
      </div>

      <GlassDialog alert open={logoutConfirm} onOpenChange={setLogoutConfirm}>
        <GlassDialogContent>
          <GlassDialogTitle>要离开收藏匣吗？</GlassDialogTitle>
          <GlassDialogDescription>
            退出后需要重新扫码才能回来，匣里的卡片不会有任何变化。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>取消</GlassDialogClose>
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
