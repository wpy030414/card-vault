import { useEffect } from 'react'
import type { CardMeta, CardOrigin } from '@cardvault/shared/types'
import { GlassButton } from '@/components/liquid-glass'
import { RingStage } from './RingStage'
import { IconFilter } from './icons'

interface VaultScreenProps {
  packName: string
  cards: CardMeta[]
  isExamining: boolean
  resetKey: number
  filterActive: boolean
  filterOpen: boolean
  onOpenFilter: () => void
  onClearFilter: () => void
  onExamine: (card: CardMeta, origin?: CardOrigin) => void
  onOpenUpload: () => void
}

export function VaultScreen({
  packName,
  cards,
  isExamining,
  resetKey,
  filterActive,
  filterOpen,
  onOpenFilter,
  onClearFilter,
  onExamine,
  onOpenUpload,
}: VaultScreenProps) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (isExamining || filterOpen) return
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
  }, [filterOpen, isExamining, onOpenUpload])

  return (
    <div className={`vault${isExamining ? ' is-examining' : ''}`}>
      {!isExamining && !filterOpen ? (
        <div className="vault-tools">
          <GlassButton
            material="tinted"
            size="lg"
            className={`vault-filter-btn w-12 !px-0 ${
              filterActive ? 'bg-rose-deep text-white' : 'bg-white/75 text-ink'
            }`}
            onClick={onOpenFilter}
            aria-label="筛选日期"
            aria-pressed={filterActive}
            title="筛选日期"
          >
            <IconFilter size={20} />
          </GlassButton>
        </div>
      ) : null}
      <RingStage
        packName={packName}
        cards={cards}
        resetKey={resetKey}
        isExamining={isExamining}
        filterActive={filterActive}
        onClearFilter={onClearFilter}
        onExamine={onExamine}
        onOpenUpload={onOpenUpload}
      />
    </div>
  )
}
