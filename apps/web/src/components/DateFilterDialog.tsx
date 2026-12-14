import { useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassInput } from '@/components/liquid-glass/glass-input'

export interface DateFilter {
  start: string
  end: string
}

interface DateFilterDialogProps {
  filter: DateFilter | null
  onApply: (filter: DateFilter | null) => void
  onClose: () => void
}

export function DateFilterDialog({ filter, onApply, onClose }: DateFilterDialogProps) {
  const [start, setStart] = useState(filter?.start ?? '')
  const [end, setEnd] = useState(filter?.end ?? '')
  const [error, setError] = useState('')
  const hasFilter = Boolean(filter?.start || filter?.end)

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (start && end && start > end) {
      setError('开始日期不能晚于结束日期')
      return
    }
    onApply(start || end ? { start, end } : null)
  }

  return (
    <GlassDialog open dismissible={false} onOpenChange={() => undefined}>
      <GlassDialogContent>
        <GlassDialogTitle>筛选日期</GlassDialogTitle>
        <GlassDialogDescription>
          只展示卡片日期在区间内的卡片，留空表示不限。
        </GlassDialogDescription>
        <form className="date-filter-form" onSubmit={submit}>
          <div className="filter-fields">
            <div className="field">
              <label htmlFor="filter-start">开始日期</label>
              <GlassInput
                id="filter-start"
                type="date"
                value={start}
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearable={false}
                onValueChange={(next) => {
                  setStart(next)
                  setError('')
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="filter-end">结束日期</label>
              <GlassInput
                id="filter-end"
                type="date"
                value={end}
                size="lg"
                material="tinted"
                className="w-full bg-white/70 text-ink"
                clearable={false}
                onValueChange={(next) => {
                  setEnd(next)
                  setError('')
                }}
              />
            </div>
          </div>
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
          {hasFilter ? (
            <button type="button" className="filter-clear-btn" onClick={() => onApply(null)}>
              清除当前筛选
            </button>
          ) : null}
          <GlassDialogFooter>
            <button type="button" className="dialog-cancel-btn" onClick={onClose}>
              取消
            </button>
            <GlassButton
              material="tinted"
              size="lg"
              type="submit"
              className="dialog-primary bg-rose-deep text-white"
            >
              应用
            </GlassButton>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  )
}
