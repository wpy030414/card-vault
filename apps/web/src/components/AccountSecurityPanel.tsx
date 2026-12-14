import { Fragment, useCallback, useEffect, useState } from 'react'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import type { PasskeyCredential } from '@cardvault/shared/types'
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
import { IconEdit, IconFingerprint, IconTrash } from './icons'

interface AccountSecurityPanelProps {
  onModalOpenChange?: (open: boolean) => void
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

/** 设置页的通行密钥管理：标题级分组 + 展示多枚通行密钥的 list card */
export function AccountSecurityPanel({ onModalOpenChange, notify }: AccountSecurityPanelProps) {
  const [passkeyEnabled, setPasskeyEnabled] = useState(false)
  const [passkeys, setPasskeys] = useState<PasskeyCredential[]>([])
  const [loadError, setLoadError] = useState('')
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [passkeyError, setPasskeyError] = useState('')

  const [renameTarget, setRenameTarget] = useState<PasskeyCredential | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameError, setRenameError] = useState('')
  const [renameBusy, setRenameBusy] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<PasskeyCredential | null>(null)
  const [deleting, setDeleting] = useState(false)

  const modalOpen = Boolean(renameTarget) || Boolean(deleteTarget)

  useEffect(() => {
    onModalOpenChange?.(modalOpen)
    return () => onModalOpenChange?.(false)
  }, [modalOpen, onModalOpenChange])

  const load = useCallback(async () => {
    try {
      const cfg = await api.authConfig()
      setPasskeyEnabled(cfg.passkeyEnabled)
      if (cfg.passkeyEnabled) {
        const result = await api.webauthnCredentials()
        setPasskeys(result.credentials)
      } else {
        setPasskeys([])
      }
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '通行密钥读取失败')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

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

  if (loadError) {
    return (
      <section className="settings-section" aria-label="通行密钥">
        <h2 className="settings-section-title">通行密钥</h2>
        <div className="settings-list panel">
          <p className="security-error" role="alert">
            {loadError}
          </p>
        </div>
      </section>
    )
  }

  if (!passkeyEnabled) return null

  return (
    <>
      {!modalOpen ? (
        <section className="settings-section" aria-label="通行密钥">
          <div className="settings-section-head">
            <h2 className="settings-section-title">通行密钥</h2>
            <GlassButton
              material="tinted"
              size="md"
              className="security-add-btn bg-white/70 text-ink"
              onClick={() => void addPasskey()}
              disabled={passkeyBusy}
              aria-label="添加通行密钥"
            >
              {passkeyBusy ? '等待验证…' : '添加'}
            </GlassButton>
          </div>
          <div className="settings-list panel passkey-card">
            {passkeyError ? (
              <p className="field-error security-error" role="alert">
                {passkeyError}
              </p>
            ) : null}
            {passkeys.length === 0 ? (
              <p className="passkey-empty">还没有绑定通行密钥，点击「添加」绑定第一枚。</p>
            ) : (
              passkeys.map((passkey, index) => {
                const label = passkey.displayName || '未命名通行密钥'
                return (
                  <Fragment key={passkey.id}>
                    {index > 0 ? <div className="settings-divider" aria-hidden="true" /> : null}
                    <div className="passkey-item">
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
                  </Fragment>
                )
              })
            )}
          </div>
        </section>
      ) : null}

      <GlassDialog
        open={Boolean(renameTarget)}
        dismissible={false}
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
        dismissible={false}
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
            <GlassDialogClose className="dialog-cancel-btn">取消</GlassDialogClose>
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
    </>
  )
}
