export const fonts = {
  'Системный': "system-ui, -apple-system, 'Segoe UI', sans-serif",
  'Inter': "'Inter Variable', sans-serif",
  'SF Pro / Segoe UI': "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif",
  'JetBrains Mono': "'JetBrains Mono Variable', monospace",
  'Georgia / Serif': "Georgia, 'Times New Roman', serif",
}
export const modes = { system: 'Системный', light: 'Светлый', dark: 'Тёмный' }
type Mode = keyof typeof modes
type Scheme = Exclude<Mode, 'system'>
export type Palette = { accent: string; bg: string; fg: string }
const palette = (bg: string, fg: string, accent: string): Palette => ({ bg, fg, accent })
export const themes = {
  'Pagrysha Dark': {
    mode: 'dark', font: 'Системный',
    dark: palette('#171714', '#F9F9F7', '#F2C94C'), light: palette('#FAF9F5', '#25241E', '#EAB308'),
  },
  'Absolutely': {
    mode: 'dark', font: 'Системный',
    dark: palette('#2D2D2B', '#F9F9F7', '#CC7D5E'), light: palette('#FFFAF5', '#372F2C', '#C66D4C'),
  },
  'Codex Graphite': {
    mode: 'dark', font: 'Inter',
    dark: palette('#202124', '#F4F5F6', '#92B7FF'), light: palette('#F9FAFC', '#21242A', '#4169CF'),
  },
  'Warm Sand': {
    mode: 'light', font: 'Georgia / Serif',
    dark: palette('#2D231F', '#F9EEDF', '#E4A16C'), light: palette('#F8F1E4', '#37291D', '#B45D32'),
  },
  'Nordic Light': {
    mode: 'light', font: 'Inter',
    dark: palette('#18232F', '#ECEFF4', '#88C0D0'), light: palette('#F3F7FC', '#232E45', '#3579AF'),
  },
} as const
export type Appearance = {
  theme: keyof typeof themes; mode: Mode; font: keyof typeof fonts
  dark: Palette; light: Palette
}
export const initial: Appearance = { theme: 'Pagrysha Dark', ...themes['Pagrysha Dark'] }
const storageKey = 'pagrysha.appearance.v1'
const os = matchMedia('(prefers-color-scheme: dark)')
export const scheme = (mode: Mode): Scheme => mode === 'system' ? (os.matches ? 'dark' : 'light') : mode
export const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value)

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const n = parseInt(hex.slice(i, i + 2), 16) / 255
    return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4
  })
  return .2126 * r + .7152 * g + .0722 * b
}
export function contrast(a: string, b: string) {
  const l = luminance(a), r = luminance(b)
  return (Math.max(l, r) + .05) / (Math.min(l, r) + .05)
}
export const ink = (hex: string) => luminance(hex) > .179 ? '#121210' : '#FFFFFF'

export function parseTheme(text: string): Appearance {
  const { mode, theme, font, light, dark } = JSON.parse(text)
  if (![mode, theme, font].every(v => typeof v === 'string') ||
    !Object.hasOwn(modes, mode) || !Object.hasOwn(themes, theme) || !Object.hasOwn(fonts, font)) throw Error()
  function read({ bg, fg, accent }: Palette) {
    if (![bg, fg, accent].every(v => typeof v === 'string' && isHex(v)) || contrast(bg, fg) < 3) throw Error()
    return palette(bg.toUpperCase(), fg.toUpperCase(), accent.toUpperCase())
  }
  return { mode, theme, font, light: read(light), dark: read(dark) }
}

function load() {
  try { return parseTheme(localStorage.getItem(storageKey) || '') }
  catch { return initial }
}
let current = load()
const listeners = new Set<() => void>()
export function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => { listeners.delete(callback) }
}
export const appearance = () => current
function apply() {
  const active = scheme(current.mode)
  const { accent, bg, fg } = current[active]
  const root = document.documentElement
  const light = luminance(bg) > .179
  root.style.colorScheme = light ? 'light' : 'dark'
  root.dataset.scheme = light ? 'light' : 'dark'
  root.style.setProperty('--bg-app', bg)
  root.style.setProperty('--fg-primary', fg)
  root.style.setProperty('--accent-color', accent)
  root.style.setProperty('--on-accent', ink(accent))
  root.style.setProperty('--font-ui', fonts[current.font])
  root.style.setProperty('--accent-ink', contrast(bg, accent) >= 4.5 ? accent :
    'color-mix(in srgb, var(--accent-color) 45%, var(--fg-primary))')
  for (const listener of listeners) listener()
}
export function updateAppearance(next: Appearance) {
  current = next
  apply()
  localStorage.setItem(storageKey, JSON.stringify(next))
}

export function startAppearance() {
  apply()
  os.addEventListener('change', () => {
    if (current.mode === 'system') {
      current = { ...current }
      apply()
    }
  })
}
