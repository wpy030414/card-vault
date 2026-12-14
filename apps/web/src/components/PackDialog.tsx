import { useCallback, useState } from 'react'
import type { PackMeta } from '@cardvault/shared/types'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import { IconClose, IconEdit, IconPack, IconPlus, IconTrash } from './icons'

interface PackDialogProps {
  packs: PackMeta[]
  currentPackId: string | null
  onSelect: (pack: PackMeta) => void
  onCreate: (name: string) => Promise<PackMeta>
  onRename: (pack: PackMeta, name: string) => Promise<void>
  onDelete: (pack: PackMeta) => Promise<void>
  onClose: () => void
  notify: (message: string, kind?: 'ok' | 'error') => void
}

export function PackDialog({
  packs,
  currentPackId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onClose,
  notify,
}: PackDialogProps) {
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [renameTarget, setRenameTarget] = useState<PackMeta | null>(null)
  const [renameName, setRenameName] = useState('')
  const [renameError, setRenameError] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<PackMeta | null>(null)
  const [deleting, setDeleting] = useState(false)

  const requestClose = useCallback(() => {
    if (creating || renaming || deleting) return
    onClose()
  }, [creating, deleting, onClose, renaming])

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    if (creating) return
    const name = newName.trim()
    if (!name) {
      setCreateError('先给新卡包起一个名字')
      document.getElementById('pack-new-name')?.focus()
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const pack = await onCreate(name)
      setNewName('')
      notify(`已创建卡包「${pack.name}」`)
      onSelect(pack)
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : '创建失败，请重试')
    } finally {
      setCreating(false)
    }
  }

  const openRename = (pack: PackMeta) => {
    setRenameTarget(pack)
    setRenameName(pack.name)
    setRenameError('')
  }

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!renameTarget || renaming) return
    const name = renameName.trim()
    if (!name) {
      setRenameError('请填写卡包名称')
      return
    }
    if (name === renameTarget.name) {
      setRenameTarget(null)
      return
    }
    setRenaming(true)
    setRenameError('')
    try {
      await onRename(renameTarget, name)
      setRenameTarget(null)
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : '保存失败，请重试')
    } finally {
      setRenaming(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return
    const target = deleteTarget
    setDeleting(true)
    try {
      await onDelete(target)
      setDeleteTarget(null)
    } catch (error) {
      notify(error instanceof Error ? error.message : '删除失败', 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="sheet-backdrop">
      {!renameTarget && !deleteTarget ? (
        <section
          className="sheet panel pack-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="卡包"
        >
          <header className="sheet-head">
            <div className="sheet-heading">
              <span className="sheet-title">卡包</span>
              <span className="sheet-sub">把卡片分门别类收进不同卡包，随时切换</span>
            </div>
            <div className="sheet-head-actions">
              <GlassButton
                material="tinted"
                size="md"
                className="icon-btn w-10 !px-0 bg-white/70 text-ink"
                onClick={requestClose}
                aria-label="关闭"
              >
                <IconClose size={17} />
              </GlassButton>
            </div>
          </header>

          <div className="sheet-body">
            <form className="pack-create" onSubmit={handleCreate}>
              <GlassInput
                id="pack-new-name"
                aria-label="新卡包名称"
                value={newName}
                maxLength={24}
                placeholder="新卡包名称，例如：游戏王 · 初版"
                autoComplete="off"
                size="lg"
                material="tinted"
                className="w-full min-w-0 bg-white/70 text-ink"
                clearLabel="清空"
                onValueChange={(next) => {
                  setNewName(next)
                  setCreateError('')
                }}
              />
              <GlassButton
                material="tinted"
                size="lg"
                type="submit"
                icon={<IconPlus size={16} />}
                iconPosition="start"
                className="bg-rose-deep text-white"
                disabled={creating}
              >
                {creating ? '创建中…' : '新建卡包'}
              </GlassButton>
            </form>
            {createError ? (
              <p className="field-error pack-error" role="alert">
                {createError}
              </p>
            ) : null}

            <div className="pack-list">
              {packs.map((pack) => {
                const active = pack.id === currentPackId
                return (
                  <div className={`pack-item${active ? ' is-active' : ''}`} key={pack.id}>
                    <button
                      type="button"
                      className="pack-item-main"
                      onClick={() => onSelect(pack)}
                      aria-label={`切换到卡包 ${pack.name}`}
                      aria-current={active ? 'true' : undefined}
                    >
                      <span className="pack-item-icon" aria-hidden="true">
                        <IconPack size={20} />
                      </span>
                      <span className="pack-item-text">
                        <strong>{pack.name}</strong>
                        <span>{pack.cardCount} 张卡片</span>
                      </span>
                      {active ? <span className="pack-item-badge">当前</span> : null}
                    </button>
                    <div className="pack-item-actions">
                      <GlassButton
                        material="tinted"
                        size="md"
                        className="icon-btn w-9 !px-0 bg-white/65 text-ink"
                        onClick={() => openRename(pack)}
                        aria-label={`重命名卡包 ${pack.name}`}
                        title="重命名卡包"
                      >
                        <IconEdit size={15} />
                      </GlassButton>
                      <GlassButton
                        material="tinted"
                        size="md"
                        className="icon-btn w-9 !px-0 bg-white/65 text-danger"
                        onClick={() => setDeleteTarget(pack)}
                        disabled={packs.length <= 1}
                        aria-label={`删除卡包 ${pack.name}`}
                        title={packs.length <= 1 ? '至少保留一个卡包' : '删除卡包'}
                      >
                        <IconTrash size={15} />
                      </GlassButton>
                    </div>
                  </div>
                )
              })}
            </div>

            <p className="pack-note">删除卡包会一并删除其中的卡片；至少保留一个卡包。</p>
          </div>
        </section>
      ) : null}

      <GlassDialog
        open={Boolean(renameTarget)}
        dismissible={false}
        onOpenChange={(open) => {
          if (!open && !renaming) setRenameTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>重命名卡包</GlassDialogTitle>
          <form className="pack-rename-form" onSubmit={handleRename}>
            <div className="field">
              <label htmlFor="pack-rename-name">
                卡包名称
                <em>{Array.from(renameName).length}/24</em>
              </label>
              <GlassInput
                id="pack-rename-name"
                value={renameName}
                maxLength={24}
                autoComplete="off"
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearLabel="清空"
                onValueChange={(next) => {
                  setRenameName(next)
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
              <button
                type="button"
                className="dialog-cancel-btn"
                onClick={() => setRenameTarget(null)}
              >
                取消
              </button>
              <GlassButton
                material="tinted"
                size="lg"
                type="submit"
                className="dialog-primary bg-rose-deep text-white"
                disabled={renaming}
              >
                {renaming ? '保存中…' : '保存'}
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      <GlassDialog
        dismissible={false}
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null)
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>删除「{deleteTarget?.name}」？</GlassDialogTitle>
          <GlassDialogDescription>
            {deleteTarget && deleteTarget.cardCount > 0
              ? `其中的 ${deleteTarget.cardCount} 张卡片也会一并删除，且无法恢复。`
              : '这个卡包是空的，删除后无法恢复。'}
          </GlassDialogDescription>
          <GlassDialogFooter>
            <button
              type="button"
              className="dialog-cancel-btn"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              取消
            </button>
            <GlassButton
              material="tinted"
              size="lg"
              className="dialog-primary bg-rose-deep text-white"
              disabled={deleting}
              onClick={() => void confirmDelete()}
            >
              {deleting ? '删除中…' : '确认删除'}
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  )
}
