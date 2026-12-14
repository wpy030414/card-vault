import { useEffect, useState } from 'react'
import type { CardMeta, CardOrigin, User } from '@cardvault/shared/types'
import { RingStage } from './RingStage'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { IconCrop, IconLogout, IconMore, IconVault } from './icons'

interface VaultScreenProps {
  user: User
  cards: CardMeta[]
  isExamining: boolean
  resetKey: number
  onExamine: (card: CardMeta, origin?: CardOrigin) => void
  onOpenUpload: () => void
  onOpenCropPresets: () => void
  onLogout: () => void
}

export function VaultScreen({
  user,
  cards,
  isExamining,
  resetKey,
  onExamine,
  onOpenUpload,
  onOpenCropPresets,
  onLogout,
}: VaultScreenProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoutConfirm, setLogoutConfirm] = useState(false)

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (isExamining || menuOpen || logoutConfirm) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault()
        onOpenUpload()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isExamining, logoutConfirm, menuOpen, onOpenUpload])

  return (
    <div className={`vault${isExamining ? ' is-examining' : ''}`}>
      <header className="vault-topbar">
        <div className="vault-brand">
          <span className="vault-brand-mark" aria-hidden="true">
            <IconVault size={19} />
          </span>
          <span className="vault-brand-name">CardVault</span>
        </div>

        <div className="user-chip">
          <UserAvatar user={user} />
          {user.nickname !== '人' ? <span className="user-name">{user.nickname}</span> : null}
          <GlassButton
            material="clear"
            size="md"
            className="icon-btn w-10 !px-0"
            onClick={() => setMenuOpen(true)}
            aria-label="收藏匣菜单"
          >
            <IconMore size={18} />
          </GlassButton>
        </div>
      </header>

      <RingStage
        cards={cards}
        resetKey={resetKey}
        isExamining={isExamining}
        onExamine={onExamine}
        onOpenUpload={onOpenUpload}
      />

      {cards.length > 0 ? (
        <GlassButton
          material="tinted"
          size="lg"
          className="add-fab w-12 !px-0 bg-rose-deep text-white"
          onClick={onOpenUpload}
          aria-label="收录新卡"
          title="收录新卡"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </GlassButton>
      ) : null}

      <GlassDialog open={menuOpen} onOpenChange={setMenuOpen}>
        <GlassDialogContent>
          <GlassDialogTitle>收藏匣</GlassDialogTitle>
          <div className="vault-menu-list">
            <GlassButton
              material="tinted"
              size="lg"
              icon={<IconCrop size={17} />}
              iconPosition="start"
              className="vault-menu-btn w-full bg-white/70 text-ink"
              onClick={() => {
                setMenuOpen(false)
                onOpenCropPresets()
              }}
            >
              自定义裁切模式
            </GlassButton>
            <div className="vault-menu-divider" aria-hidden="true" />
            <GlassButton
              material="tinted"
              size="lg"
              icon={<IconLogout size={17} />}
              iconPosition="start"
              className="vault-menu-btn w-full bg-white/60 text-danger"
              onClick={() => {
                setMenuOpen(false)
                setLogoutConfirm(true)
              }}
            >
              退出登录
            </GlassButton>
          </div>
          <GlassDialogFooter>
            <GlassDialogClose>关闭</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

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
      <span className="user-avatar">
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
    <span className="user-avatar" aria-hidden="true">
      {Array.from(user.nickname)[0] ?? 'C'}
    </span>
  )
}
