// dte:B8 puzzleBookLook
import type { FamilyId, Palette } from '../puzzles/types'

export const INKS: (FamilyId | 'home')[] = ['home', 'digits', 'shade', 'lines', 'place', 'carve', 'probe']

export const LIGHT: Palette = {
  dark: false,
  paper: '#f3f3ee',
  raised: '#fffffc',
  ink: '#1c1b20',
  soft: '#6b6972',
  faint: '#c7c6c1',
  dot: '#d6d5cf',
  marker: '#ffd52e',
  bad: '#d4232b',
  spots: ['#f5590a', '#2a5bd7', '#7a4fc0', '#008a57', '#e0338a', '#007f89', '#c07f00'],
}
export const DARK: Palette = {
  dark: true,
  paper: '#16161a',
  raised: '#212126',
  ink: '#eceae4',
  soft: '#a3a1ab',
  faint: '#47464f',
  dot: '#2c2b32',
  marker: '#b38f00',
  bad: '#ff6166',
  spots: ['#ff7a33', '#7ba0ff', '#b592f5', '#3cc78c', '#ff74b8', '#3fbec8', '#f0b429'],
}

export const inkOf = (pal: Palette, f: FamilyId | 'home'): string => pal.spots[INKS.indexOf(f)]

const rgb = new Map<string, string>()
export function tint(color: string, alpha: number): string {
  let c = rgb.get(color)
  if (!c) {
    const n = parseInt(color.slice(1), 16)
    rgb.set(color, (c = `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`))
  }
  return `rgba(${c}, ${alpha})`
}

/** Hand the palette to the stylesheet, so canvas and page always match. */
export function paint(pal: Palette): void {
  const st = document.documentElement.style
  for (const k of ['paper', 'raised', 'ink', 'soft', 'faint', 'dot', 'marker', 'bad'] as const) st.setProperty(`--${k}`, pal[k])
  INKS.forEach((f, i) => st.setProperty(`--${f}`, pal.spots[i]))
  st.colorScheme = pal.dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', pal.paper)
}
