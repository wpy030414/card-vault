import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, api } from './api'
import { BottomTabbar, type MainView } from './components/BottomTabbar'
import { CropPresetDialog } from './components/CropPresetDialog'
import { DateFilterDialog, type DateFilter } from './components/DateFilterDialog'
import { ExamineView } from './components/ExamineView'
import { LoginScreen } from './components/LoginScreen'
import { PackDialog } from './components/PackDialog'
import { SettingsScreen } from './components/SettingsScreen'
import { UploadDialog } from './components/UploadDialog'
import { VaultScreen } from './components/VaultScreen'
import { GlassCard } from './components/liquid-glass'
import { IconVault } from './components/icons'
import { applyThemeMode, readThemeMode, storeThemeMode, type ThemeMode } from './lib/theme'
import type {
  CardMeta,
  CardOrigin,
  CropPreset,
  CropQuad,
  PackMeta,
  User,
} from '@cardvault/shared/types'

type AuthState = { status: 'loading' } | { status: 'anon' } | { status: 'authed'; user: User }

const PACK_STORAGE_KEY = 'cardvault.pack'

function readStoredPackId(): string | null {
  try {
    return window.localStorage.getItem(PACK_STORAGE_KEY)
  } catch {
    return null
  }
}

function storePackId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(PACK_STORAGE_KEY, id)
    else window.localStorage.removeItem(PACK_STORAGE_KEY)
  } catch {
    // 隐私模式下 localStorage 可能不可写，忽略即可
  }
}

/** 与 GET /api/cards 一致：卡片日期倒序，同日按创建时间倒序 */
function sortCards(list: CardMeta[]): CardMeta[] {
  return [...list].sort((a, b) => {
    if (a.cardDate !== b.cardDate) return a.cardDate < b.cardDate ? 1 : -1
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })
}

interface Toast {
  id: number
  message: string
  kind: 'ok' | 'error'
}

const LOGIN_NOTICES: Record<string, string> = {
  expired: '二维码已过期，请重新扫码',
  denied: '已取消 QQ 授权',
  failed: '登录没有完成，请再试一次',
  qq_unconfigured: 'QQ 登录尚未配置，请参考 README 或 .env.example',
}

export default function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })
  const [cards, setCards] = useState<CardMeta[]>([])
  const [cardsLoaded, setCardsLoaded] = useState(false)
  const [packs, setPacks] = useState<PackMeta[]>([])
  const [packsLoaded, setPacksLoaded] = useState(false)
  const [currentPackId, setCurrentPackId] = useState<string | null>(null)
  const [view, setView] = useState<MainView>('cards')
  const [packDialogOpen, setPackDialogOpen] = useState(false)
  const [examineId, setExamineId] = useState<string | null>(null)
  const [examineOrigin, setExamineOrigin] = useState<CardOrigin | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [presets, setPresets] = useState<CropPreset[]>([])
  const [presetManagerOpen, setPresetManagerOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [dateFilter, setDateFilter] = useState<DateFilter | null>(null)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readThemeMode())
  const [resetKey, setResetKey] = useState(0)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  useEffect(() => applyThemeMode(themeMode), [themeMode])

  const handleThemeModeChange = useCallback((mode: ThemeMode) => {
    storeThemeMode(mode)
    setThemeMode(mode)
  }, [])

  const notice = useMemo(() => {
    const code = new URLSearchParams(window.location.search).get('login')
    return code ? (LOGIN_NOTICES[code] ?? null) : null
  }, [])

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('login')) return
    const url = new URL(window.location.href)
    url.searchParams.delete('login')
    window.history.replaceState({}, '', url)
  }, [])

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ id: Date.now() + Math.random(), message, kind })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 4200)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    }
  }, [])

  useEffect(() => {
    let alive = true
    api
      .me()
      .then(({ user }) => {
        if (alive) setAuth({ status: 'authed', user })
      })
      .catch((error: unknown) => {
        if (!alive) return
        setAuth({ status: 'anon' })
        if (!(error instanceof ApiError && error.status === 401)) {
          notify(error instanceof Error ? error.message : '无法连接服务端', 'error')
        }
      })
    return () => {
      alive = false
    }
  }, [notify])

  const loadCards = useCallback(async () => {
    try {
      const result = await api.cards()
      setCards(result.cards)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setAuth({ status: 'anon' })
        return
      }
      notify(error instanceof Error ? error.message : '藏品读取失败', 'error')
    } finally {
      setCardsLoaded(true)
    }
  }, [notify])

  const loadPacks = useCallback(async () => {
    try {
      const result = await api.packs()
      setPacks(result.packs)
      setCurrentPackId((current) => {
        if (current && result.packs.some((pack) => pack.id === current)) return current
        const stored = readStoredPackId()
        if (stored && result.packs.some((pack) => pack.id === stored)) return stored
        return result.packs[0]?.id ?? null
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setAuth({ status: 'anon' })
        return
      }
      notify(error instanceof Error ? error.message : '卡包读取失败', 'error')
    } finally {
      setPacksLoaded(true)
    }
  }, [notify])

  const loadPresets = useCallback(async () => {
    try {
      const result = await api.cropPresets()
      setPresets(result.presets)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setAuth({ status: 'anon' })
        return
      }
      notify(error instanceof Error ? error.message : '裁切模式读取失败', 'error')
    }
  }, [notify])

  useEffect(() => {
    if (auth.status !== 'authed') {
      setCardsLoaded(false)
      setPacksLoaded(false)
      setPacks([])
      setPresets([])
      setCurrentPackId(null)
      setView('cards')
      return
    }
    void loadPacks()
    void loadCards()
    void loadPresets()
  }, [auth.status, loadCards, loadPacks, loadPresets])

  const handleAuthed = useCallback((user: User) => {
    setAuth({ status: 'authed', user })
    setCardsLoaded(false)
    setPacksLoaded(false)
  }, [])

  const handleLogout = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // 本地状态仍然清掉，避免卡在旧会话里
    }
    setAuth({ status: 'anon' })
    setCards([])
    setCardsLoaded(false)
    setPacks([])
    setPacksLoaded(false)
    setCurrentPackId(null)
    storePackId(null)
    setView('cards')
    setExamineId(null)
    setExamineOrigin(null)
    setUploadOpen(false)
    setPresets([])
    setPresetManagerOpen(false)
    setPackDialogOpen(false)
    setFilterOpen(false)
    setDateFilter(null)
  }, [])

  const handleCreated = useCallback(
    (card: CardMeta) => {
      setCards((current) => sortCards([card, ...current]))
      setUploadOpen(false)
      setCurrentPackId(card.packId)
      storePackId(card.packId)
      setView('cards')
      setResetKey((value) => value + 1)
      const packName = packs.find((pack) => pack.id === card.packId)?.name
      notify(packName ? `《${card.title}》已收入「${packName}」` : `《${card.title}》已收入匣中`)
    },
    [notify, packs],
  )

  const handlePresetCreate = useCallback(async (input: { name: string; quad: CropQuad }) => {
    const { preset } = await api.createCropPreset(input)
    setPresets((current) => [preset, ...current])
  }, [])

  const handlePresetDelete = useCallback(async (preset: CropPreset) => {
    await api.deleteCropPreset(preset.id)
    setPresets((current) => current.filter((item) => item.id !== preset.id))
  }, [])

  const handleUpdate = useCallback(
    async (
      card: CardMeta,
      patch: { title: string; cardDate: string; holo: boolean; packId?: string },
    ) => {
      const result = await api.updateCard(card.id, patch)
      setCards((current) =>
        sortCards(current.map((item) => (item.id === card.id ? result.card : item))),
      )
      if (result.card.packId !== card.packId) {
        const targetName = packs.find((pack) => pack.id === result.card.packId)?.name
        notify(targetName ? `《${result.card.title}》已移到「${targetName}」` : '已保存')
      } else {
        notify('已保存')
      }
    },
    [notify, packs],
  )

  const handleDelete = useCallback(
    async (card: CardMeta) => {
      try {
        await api.deleteCard(card.id)
        setCards((current) => current.filter((item) => item.id !== card.id))
        setExamineId(null)
        setExamineOrigin(null)
        notify(`《${card.title}》已从匣中移除`)
      } catch (error) {
        notify(error instanceof Error ? error.message : '删除失败', 'error')
      }
    },
    [notify],
  )

  const handlePackSelect = useCallback((pack: PackMeta) => {
    setCurrentPackId(pack.id)
    storePackId(pack.id)
    setView('cards')
    setExamineId(null)
    setExamineOrigin(null)
    setPackDialogOpen(false)
    setResetKey((value) => value + 1)
  }, [])

  const handlePackCreate = useCallback(async (name: string): Promise<PackMeta> => {
    const { pack } = await api.createPack(name)
    setPacks((current) => [...current, pack])
    return pack
  }, [])

  const handlePackRename = useCallback(
    async (pack: PackMeta, name: string) => {
      const result = await api.renamePack(pack.id, name)
      setPacks((current) =>
        current.map((item) => (item.id === result.pack.id ? result.pack : item)),
      )
      notify(`卡包已重命名为「${result.pack.name}」`)
    },
    [notify],
  )

  const handlePackDelete = useCallback(
    async (pack: PackMeta) => {
      await api.deletePack(pack.id)
      const remaining = packs.filter((item) => item.id !== pack.id)
      setPacks(remaining)
      setCards((current) => current.filter((card) => card.packId !== pack.id))
      if (currentPackId === pack.id) {
        const next = remaining[0]?.id ?? null
        setCurrentPackId(next)
        storePackId(next)
        setExamineId(null)
        setExamineOrigin(null)
      }
      notify(`已删除卡包「${pack.name}」`)
    },
    [currentPackId, notify, packs],
  )

  const handleViewChange = useCallback((next: MainView) => {
    setView(next)
    setExamineId(null)
    setExamineOrigin(null)
  }, [])

  const handleUserUpdated = useCallback((user: User) => {
    setAuth({ status: 'authed', user })
  }, [])

  const packCards = useMemo(() => {
    return cards.filter((card) => {
      if (card.packId !== currentPackId) return false
      if (!dateFilter) return true
      if (dateFilter.start && card.cardDate < dateFilter.start) return false
      if (dateFilter.end && card.cardDate > dateFilter.end) return false
      return true
    })
  }, [cards, currentPackId, dateFilter])

  const filterActive = Boolean(dateFilter && (dateFilter.start || dateFilter.end))

  const handleApplyFilter = useCallback((next: DateFilter | null) => {
    setDateFilter(next && (next.start || next.end) ? next : null)
    setFilterOpen(false)
  }, [])

  const displayedPacks = useMemo(() => {
    const counts = new Map<string, number>()
    for (const card of cards) counts.set(card.packId, (counts.get(card.packId) ?? 0) + 1)
    return packs.map((pack) => ({ ...pack, cardCount: counts.get(pack.id) ?? 0 }))
  }, [cards, packs])

  const currentPack = packs.find((pack) => pack.id === currentPackId) ?? null

  const examineIndex = examineId ? packCards.findIndex((card) => card.id === examineId) : -1
  const examineCard = examineIndex >= 0 ? (packCards[examineIndex] ?? null) : null
  const goExamine = (index: number) => {
    const target = packCards[index]
    if (!target) return
    setExamineId(target.id)
    setExamineOrigin(null)
  }

  if (auth.status === 'loading') {
    return <Boot caption="正在启封…" />
  }

  if (auth.status === 'anon') {
    return (
      <>
        <LoginScreen onAuthed={handleAuthed} notice={notice} />
        <ToastView toast={toast} />
      </>
    )
  }

  if (!cardsLoaded || !packsLoaded) {
    return <Boot caption="正在清点藏品…" />
  }

  return (
    <>
      {view === 'settings' ? (
        <SettingsScreen
          user={auth.user}
          onUserUpdated={handleUserUpdated}
          themeMode={themeMode}
          onThemeModeChange={handleThemeModeChange}
          onOpenCropPresets={() => setPresetManagerOpen(true)}
          onLogout={() => void handleLogout()}
          notify={notify}
        />
      ) : (
        <VaultScreen
          key={currentPackId ?? 'empty'}
          packName={currentPack?.name ?? '卡包'}
          cards={packCards}
          isExamining={Boolean(examineCard)}
          resetKey={resetKey}
          filterActive={filterActive}
          filterOpen={filterOpen}
          onOpenFilter={() => setFilterOpen(true)}
          onClearFilter={() => setDateFilter(null)}
          onExamine={(card, origin) => {
            setExamineId(card.id)
            setExamineOrigin(origin ?? null)
          }}
          onOpenUpload={() => setUploadOpen(true)}
        />
      )}

      {!examineCard ? (
        <BottomTabbar
          view={view}
          onViewChange={handleViewChange}
          onOpenPacks={() => setPackDialogOpen(true)}
          onAdd={() => setUploadOpen(true)}
        />
      ) : null}

      {examineCard ? (
        <ExamineView
          card={examineCard}
          packs={displayedPacks}
          origin={examineOrigin}
          onClose={() => {
            setExamineId(null)
            setExamineOrigin(null)
          }}
          onEdit={handleUpdate}
          onDelete={(card) => void handleDelete(card)}
          onPrevious={examineIndex > 0 ? () => goExamine(examineIndex - 1) : undefined}
          onNext={
            examineIndex >= 0 && examineIndex < packCards.length - 1
              ? () => goExamine(examineIndex + 1)
              : undefined
          }
        />
      ) : null}

      {uploadOpen ? (
        <UploadDialog
          packId={currentPackId ?? ''}
          packName={currentPack?.name ?? ''}
          presets={presets}
          onClose={() => setUploadOpen(false)}
          onCreated={handleCreated}
          notify={notify}
        />
      ) : null}

      {packDialogOpen ? (
        <PackDialog
          packs={displayedPacks}
          currentPackId={currentPackId}
          onSelect={handlePackSelect}
          onCreate={handlePackCreate}
          onRename={handlePackRename}
          onDelete={handlePackDelete}
          onClose={() => setPackDialogOpen(false)}
          notify={notify}
        />
      ) : null}

      {presetManagerOpen ? (
        <CropPresetDialog
          presets={presets}
          onClose={() => setPresetManagerOpen(false)}
          onCreate={handlePresetCreate}
          onDelete={handlePresetDelete}
          notify={notify}
        />
      ) : null}

      {filterOpen ? (
        <DateFilterDialog
          filter={dateFilter}
          onApply={handleApplyFilter}
          onClose={() => setFilterOpen(false)}
        />
      ) : null}

      <ToastView toast={toast} />
    </>
  )
}

function Boot({ caption }: { caption: string }) {
  return (
    <div className="boot">
      <div className="boot-seal" aria-hidden="true">
        <IconVault size={40} />
      </div>
      <p className="boot-caption">{caption}</p>
    </div>
  )
}

function ToastView({ toast }: { toast: Toast | null }) {
  if (!toast) return null
  return (
    <div className="toast" data-kind={toast.kind} key={toast.id} role="status">
      <GlassCard className="toast-card relative rounded-full px-5 py-2.5" tint={0.78} blur={10}>
        <span className="toast-text">{toast.message}</span>
      </GlassCard>
    </div>
  )
}
