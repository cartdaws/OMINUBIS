import { ib, icon, command, type Icon } from './ui'

// The six instruments, drawn as plain line icons.
const tools: [string, Icon][] = [
  ['World', 'Globe'],
  ['People', 'Users'],
  ['Powers', 'Zap'],
  ['Build', 'Hammer'],
  ['Faith', 'Landmark'],
  ['History', 'ScrollText'],
]
/** One-tap commands. An empty or flat world has nobody to join and no room for towns. */
export const quick = (settled: boolean) =>
  (settled
    ? command('Found a town here', 'New town', 'House')
    : command('Spawn two humans', 'Create life', 'Users')) +
  command('Make it rain', 'Bring rain', 'CloudRain') +
  (settled
    ? command('Walk among them', 'Live as a human', 'Users')
    : command('Plant a forest here', 'Grow forest', 'TreePine')) +
  ib('powers', 'More powers', 'Ellipsis', 'chip')
/** Game seconds per real second, with how each is shown and named. */
export const speeds: [number, string, string][] = [
  [1, '1s', 'Real time: one second per second'],
  [60, '1m', 'One minute per second'],
  [3600, '1h', 'One hour per second'],
  [86400, '1d', 'One day per second'],
  [604800, '1w', 'One week per second'],
]
/** A day dial: noon at the top, midnight at the bottom, night shaded. The hand is the sun. */
function dial() {
  const at = (h: number, r: number) => {
    const a = ((h / 24) * 360 + 180) * (Math.PI / 180)
    return `${(22 + r * Math.sin(a)).toFixed(2)} ${(22 - r * Math.cos(a)).toFixed(2)}`
  }
  const ticks = Array.from(
    { length: 24 },
    (_, h) => `M${at(h, h % 6 ? 18.6 : 16.4)}L${at(h, 20.4)}`
  ).join('')
  return `<svg id="dial" viewBox="0 0 44 44" aria-hidden="true"><circle class="face" cx="22" cy="22" r="20.5"/><path class="night" d="M${at(18, 20.5)}A20.5 20.5 0 0 0 ${at(6, 20.5)}Z"/><path class="ticks" d="${ticks}"/><circle class="axis" cx="22" cy="22" r="1.6"/><g id="hand"><path d="M22 22V9"/><circle cx="22" cy="8.4" r="3.3"/></g></svg>`
}
export function hud() {
  return `<button id="brand" data-do="worlds" title="New world, saves and timelines"><img src="/eye.svg" alt=""><span><strong>Ominubis</strong><span id="worldName"></span></span>${icon('ChevronDown', 16)}</button>
 <div id="clock" class="glass"><button data-do="time" id="date" title="Time travel">${dial()}<span id="when"><b id="day"></b><small id="hour"></small></span></button>
 <div id="speeds">${ib('pause', 'Pause (Space)', 'Pause')}<span id="rates">${speeds
   .map(
     ([s, label, name], i) => `<button data-do="speed:${s}" title="${name} (${i + 1})">${label}</button>`
   )
   .join('')}</span></div></div>
 <div id="status"><div class="glass" id="counts"><button data-do="people" title="Population">${icon('Users', 19)}<b id="population"></b></button><button data-do="world" title="Stored food">${icon('Wheat', 19)}<b id="food"></b></button><button data-do="world" title="Mean divine opinion, −100 to +100">${icon('Eye', 19)}<b id="faith"></b></button></div><div class="glass" id="settings">${ib('audio', 'Sound', 'VolumeX')}${ib('settings', 'Settings', 'Settings', '', 21)}</div></div>
 <nav id="tools" class="glass">${tools.map(([n, i]) => `<button data-do="${n.toLowerCase()}">${icon(i, 23)}${n}</button>`).join('')}</nav>
 <div id="events" class="glass"></div>
 <div id="perils" aria-live="polite"></div>
 <div id="divinity"><button id="news" class="chip" data-do="news" hidden>${icon('Feather', 16)}<span>New: natural disasters</span></button><form id="command" class="glass">
 <button type="button" data-do="powers" title="Divine powers" aria-label="Divine powers">${icon('Zap', 22)}</button><input id="words" placeholder="Speak, and the world will answer…" aria-label="Divine command" maxlength="160" autocomplete="off"><button title="Preview command" aria-label="Preview command" class="gold">${icon('ArrowUp', 20)}</button></form>
 <div id="quick">${quick(true)}</div></div>
 <div id="orbitGuide">${icon('Orbit', 17)}<span>Drag to rotate</span><b>·</b><span>Zoom in to explore</span></div>
 <div id="camera">${ib('globe', 'Toggle planet view (G)', 'Globe', 'glass', 22)}${ib('layers', 'Map layers', 'Layers', 'glass', 21)}${ib('reset', 'Return to settlement', 'Compass', 'glass', 22)}<div class="glass">${ib('zoom-in', 'Zoom in', 'Plus', '', 22)}${ib('zoom-out', 'Zoom out', 'Minus', '', 22)}</div></div>
 <div id="badge" hidden></div>`
}
