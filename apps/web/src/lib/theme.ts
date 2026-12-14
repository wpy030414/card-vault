export type ThemeMode = 'system' | 'light' | 'dark'

const THEME_STORAGE_KEY = 'cardvault.theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

export function readThemeMode(): ThemeMode {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (value === 'system' || value === 'light' || value === 'dark') return value
  } catch {
    // localStorage 不可用时回退到跟随系统
  }
  return 'system'
}

export function storeThemeMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    // 忽略隐私模式下的写入失败
  }
}

function resolvedTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'system') return mode
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

function writeTheme(mode: ThemeMode): void {
  const resolved = resolvedTheme(mode)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved
}

/** 同步应用一次主题（启动时用于避免闪烁） */
export function syncThemeMode(mode: ThemeMode): void {
  writeTheme(mode)
}

/** 应用主题并在「跟随系统」时监听系统主题变化；返回清理函数 */
export function applyThemeMode(mode: ThemeMode): () => void {
  writeTheme(mode)
  if (mode !== 'system') return () => undefined
  const media = window.matchMedia(DARK_QUERY)
  const onChange = () => writeTheme('system')
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
