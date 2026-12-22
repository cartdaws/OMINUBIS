import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CircleHelp,
  X,
  Play,
  Pause,
  FastForward,
  SkipForward,
  Plus,
  Minus,
  Settings,
  Volume2,
  VolumeX,
  Layers,
  Search,
  Target,
  Compass,
  Sun,
  Moon,
  CloudRain,
  Leaf,
  Snowflake,
  Users,
  Wheat,
  Sparkles,
  Mountain,
  TreePine,
  Heart,
  Baby,
  Church,
  Hammer,
  Skull,
  ScrollText,
  Eye,
  History,
  Dna,
  Save,
  Globe,
  Shuffle,
  Clock,
  BookOpen,
  Pencil,
  Undo2,
  Trash2,
  ArrowRight,
  Check,
  MapPin,
  House,
  FlaskConical,
  Sprout,
  Zap,
  Feather,
  Orbit,
  Landmark,
  Ellipsis,
  CircleArrowRight,
  RotateCcw,
  GitBranch,
  Scissors,
  Microscope,
  Footprints,
  ScanEye,
  Ghost,
  type IconNode,
} from 'lucide'
import type { World, EventKind } from './model'
export const icons = {
  GitBranch,
  Scissors,
  Microscope,
  Footprints,
  ScanEye,
  Ghost,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CircleHelp,
  X,
  Play,
  Pause,
  FastForward,
  SkipForward,
  Plus,
  Minus,
  Settings,
  Volume2,
  VolumeX,
  Layers,
  Search,
  Target,
  Compass,
  Sun,
  Moon,
  CloudRain,
  Leaf,
  Snowflake,
  Users,
  Wheat,
  Sparkles,
  Mountain,
  TreePine,
  Heart,
  Baby,
  Church,
  Hammer,
  Skull,
  ScrollText,
  Eye,
  History,
  Dna,
  Save,
  Globe,
  Shuffle,
  Clock,
  BookOpen,
  Pencil,
  Undo2,
  Trash2,
  ArrowRight,
  Check,
  MapPin,
  House,
  FlaskConical,
  Sprout,
  Zap,
  Feather,
  Orbit,
  Landmark,
  Ellipsis,
  CircleArrowRight,
  RotateCcw,
}
export type Icon = keyof typeof icons
export function icon(name: Icon, size = 18) {
  const items: IconNode = icons[name]
  return `<svg aria-hidden="true" class="i i${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${items
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>'
    )
    .join('')}</svg>`
}
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
export const escape = (val: unknown) =>
  String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
export const btn = (action: string, label: string, i?: Icon, cls = '') =>
  `<button type="button" data-do="${escape(action)}" class="${cls}">${i ? icon(i) : ''}${escape(label)}</button>`
export const ib = (action: string, label: string, i: Icon, cls = '', size = 19) =>
  `<button type="button" data-do="${escape(action)}" class="ib ${cls}" title="${label}" aria-label="${label}">${icon(i, size)}</button>`
export const eventIcons: Record<EventKind, Icon> = {
  birth: 'Baby',
  death: 'Skull',
  society: 'Users',
  build: 'Hammer',
  divine: 'Sparkles',
  discovery: 'FlaskConical',
  love: 'Heart',
  nature: 'Sprout',
}
export const DAY = 86400
/** Seconds since midnight. Worlds saved before the clock existed wake at eight. */
export const clockOf = (w: World) => w.clock ?? 8 * 3600
const two = (n: number) => String(Math.floor(n)).padStart(2, '0')
export const hour = (s: number, seconds = false) =>
  two(s / 3600) + ':' + two((s / 60) % 60) + (seconds ? ':' + two(s % 60) : '')
export const date = (d: number) => `Year ${1 + Math.floor(d / 120)} · Day ${1 + (d % 120)}`
export const num = (n: number) => Math.round(n).toLocaleString('en-US')
export const food = (w: World) => w.villages.reduce((n, v) => n + v.food, 0)
export const faith = (w: World) => w.people.reduce((n, p) => n + p.faith, 0) / (w.people.length || 1)
export const pct = (n: number) => Math.round(n * 100) + '%'
export const row = (label: string, val: unknown) =>
  `<div class="row"><span>${escape(label)}</span><b>${escape(val)}</b></div>`
export const command = (s: string, name = s, i?: Icon) => btn('cmd:' + s, name, i, 'chip')
export const title = (s: string, i: Icon) =>
  `<header>${icon(i, 23)}<h2>${escape(s)}</h2>${ib('close', 'Close', 'X')}</header>`
