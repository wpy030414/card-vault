import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { IconPack, IconPlus } from './icons'

export type MainView = 'cards' | 'settings'

interface BottomTabbarProps {
  view: MainView
  onViewChange: (view: MainView) => void
  onOpenPacks: () => void
  onAdd: () => void
}

const VIEW_OPTIONS = [
  { value: 'cards' as const, label: '卡片' },
  { value: 'settings' as const, label: '设置' },
]

/** 底部悬浮导航：左切卡包，中间切换卡片/设置，右新增卡片 */
export function BottomTabbar({ view, onViewChange, onOpenPacks, onAdd }: BottomTabbarProps) {
  return (
    <nav className="bottom-tabbar" aria-label="主导航">
      <GlassButton
        material="tinted"
        size="lg"
        className="tabbar-icon w-12 !px-0 bg-white/75 text-ink"
        onClick={onOpenPacks}
        aria-label="切换卡包"
        title="切换卡包"
      >
        <IconPack size={20} />
      </GlassButton>

      <GlassTabs
        aria-label="页面切换"
        size="lg"
        value={view}
        onValueChange={onViewChange}
        options={VIEW_OPTIONS}
        highlightClassName="bg-white dark:bg-white/15"
        className="tabbar-tabs"
      />

      <GlassButton
        material="tinted"
        size="lg"
        className="tabbar-add add-fab w-12 !px-0 bg-rose-deep text-white"
        onClick={onAdd}
        aria-label="收录新卡"
        title="收录新卡"
      >
        <IconPlus size={21} />
      </GlassButton>
    </nav>
  )
}
