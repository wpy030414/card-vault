import { useEffect } from 'react'
import type { CardMeta, CardOrigin } from '@cardvault/shared/types'
import { RingStage } from './RingStage'
import { IconPack, IconVault } from './icons'

interface VaultScreenProps {
  packName: string
  cards: CardMeta[]
  isExamining: boolean
  resetKey: number
  onExamine: (card: CardMeta, origin?: CardOrigin) => void
  onOpenUpload: () => void
}

export function VaultScreen({
  packName,
  cards,
  isExamining,
  resetKey,
  onExamine,
  onOpenUpload,
}: VaultScreenProps) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (isExamining) return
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
  }, [isExamining, onOpenUpload])

  return (
    <div className={`vault${isExamining ? ' is-examining' : ''}`}>
      <header className="vault-topbar">
        <div className="vault-brand">
          <span className="vault-brand-mark" aria-hidden="true">
            <IconVault size={19} />
          </span>
          <span className="vault-brand-name">CardVault</span>
        </div>

        <div className="vault-pack-tag" title={packName}>
          <IconPack size={15} />
          <span className="vault-pack-name">{packName}</span>
        </div>
      </header>

      <RingStage
        cards={cards}
        resetKey={resetKey}
        isExamining={isExamining}
        onExamine={onExamine}
        onOpenUpload={onOpenUpload}
      />
    </div>
  )
}
