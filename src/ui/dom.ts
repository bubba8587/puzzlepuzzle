// dte:B11 mobileFirst
type Child = Node | string | number | null | undefined | false
type Props = Record<string, unknown>

/** Make an element. `on*` become listeners, `class` and attributes are set as written. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'style') el.style.cssText = v as string
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c))
  return el
}

export function svg(markup: string, size = 24): SVGElement {
  const t = document.createElement('template')
  t.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${markup}</svg>`
  return t.content.firstChild as SVGElement
}

const line = (d: string): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
export const ICONS = {
  /** The currency: one cell with its answer showing. */
  hint: '<path d="M12 1.8 20.8 6.9v10.2L12 22.2 3.2 17.1V6.9Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/>',
  back: line('M14.5 5 7.5 12l7 7'),
  undo: line('M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3'),
  redo: line('m16 5 4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3'),
  help: line('M9 9a3 3 0 1 1 4.4 2.7c-.9.5-1.4 1-1.4 2.1M12 17.6v.1') + '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/>',
  menu: line('M4 7h16M4 12h16M4 17h16'),
  close: line('M6 6l12 12M18 6 6 18'),
  erase: line('M9 6h11v12H9l-6-6ZM12.5 9.8l4.4 4.4M16.9 9.8l-4.4 4.4'),
  note: line('M5 19l1-4L16 5l3 3L9 18ZM13.5 7.500l3 3'),
  aim: line('M12 3v5M12 16v5M3 12h5M16 12h5') + '<circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  hand: line('M12 3v18M3 12h18M12 3 9.500 5.500M12 3l2.500 2.500M12 21l-2.500-2.500M12 21l2.500-2.500M3 12l2.500-2.500M3 12l2.500 2.500M21 12l-2.500-2.500M21 12l-2.500 2.500'),
  torus: '<ellipse cx="12" cy="12" rx="10" ry="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.500 11c1.200 1.700 2.700 2.400 4.500 2.400s3.300-.7 4.500-2.400M8.600 12.200c.9-1 2-1.500 3.400-1.500s2.500.5 3.400 1.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  fit: line('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  page: line('M4 7l5-2 6 2 5-2v12l-5 2-6-2-5 2ZM9 5v12M15 7v12'),
  sound: line('M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11'),
  mute: line('M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5'),
} as const
export type IconName = keyof typeof ICONS
export const icon = (name: IconName, size = 24): SVGElement => svg(ICONS[name], size)

const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc']
/** 940, 12,480, 3.42M. Small numbers keep a decimal so slow income is visible. */
export function fmt(n: number, small = false): string {
  if (!Number.isFinite(n)) return '0'
  if (n < 100_000) return small && n < 100 ? (n < 10 ? n.toFixed(2) : n.toFixed(1)) : Math.floor(n).toLocaleString('en-US')
  const k = Math.floor(Math.log10(n) / 3)
  if (k >= UNITS.length) return n.toExponential(2).replace('+', '')
  const x = n / 1000 ** k
  return (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : x.toFixed(0)) + UNITS[k]
}
export function clock(sec: number): string {
  const s = Math.round(sec)
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}
export function span(sec: number): string {
  const m = Math.round(sec / 60)
  if (m < 60) return `${m} min`
  const hrs = Math.floor(m / 60)
  return m % 60 ? `${hrs} h ${m % 60} min` : `${hrs} h`
}
