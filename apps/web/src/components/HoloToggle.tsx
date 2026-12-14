import { Switch } from '@/components/liquid-glass/controls/Switch'

interface HoloToggleProps {
  checked: boolean
  onChange: (value: boolean) => void
}

/** 镀层开关：只有开启的卡片才会在端详时浮现镭射彩光 */
export function HoloToggle({ checked, onChange }: HoloToggleProps) {
  return (
    <div className="holo-toggle">
      <Switch
        label="镀层"
        description="开启后卡面会浮现镭射彩光"
        checked={checked}
        onChange={onChange}
        color="#b65d6a"
        size="md"
      />
    </div>
  )
}
