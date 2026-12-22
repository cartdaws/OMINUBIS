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
export function hud() {
  return `<button id="brand" data-do="worlds" title="New world, saves and timelines"><img src="/eye.svg" alt=""><span><strong>Ominubis</strong><span id="worldName"></span></span>${icon('ChevronDown', 16)}</button>
 <div id="clock" class="glass"><button data-do="time" id="date" title="Time travel"></button>
 <div id="speeds">${(
   [
     ['pause', 'Pause', 'Pause'],
     ['speed:1', 'Normal speed', 'Play'],
     ['speed:5', '5× speed', 'FastForward'],
     ['speed:25', '25× speed', 'SkipForward'],
   ] as [string, string, Icon][]
 )
   .map((a) => ib(...a))
   .join('')}</div></div>
 <div id="status"><div class="glass" id="counts"><button data-do="people" title="Population">${icon('Users', 19)}<b id="population"></b></button><button data-do="world" title="Stored food">${icon('Wheat', 19)}<b id="food"></b></button><button data-do="world" title="Mean divine opinion, −100 to +100">${icon('Eye', 19)}<b id="faith"></b></button></div><div class="glass" id="settings">${ib('audio', 'Sound', 'VolumeX')}${ib('settings', 'Settings', 'Settings', '', 21)}</div></div>
 <nav id="tools" class="glass">${tools.map(([n, i]) => `<button data-do="${n.toLowerCase()}">${icon(i, 23)}${n}</button>`).join('')}</nav>
 <div id="events" class="glass"></div>
 <div id="divinity"><button id="news" class="chip" data-do="news" hidden>${icon('Feather', 16)}<span>New things to try: towns, faith, a human life</span></button><form id="command" class="glass">
 <button type="button" data-do="powers" title="Divine powers" aria-label="Divine powers">${icon('Zap', 22)}</button><input id="words" placeholder="Speak, and the world will answer…" aria-label="Divine command" maxlength="160" autocomplete="off"><button title="Preview command" aria-label="Preview command" class="gold">${icon('ArrowUp', 20)}</button></form>
 <div id="quick">${quick(true)}</div></div>
 <div id="orbitGuide">${icon('Orbit', 17)}<span>Drag to rotate</span><b>·</b><span>Zoom in to explore</span></div>
 <div id="camera">${ib('globe', 'Toggle planet view (G)', 'Globe', 'glass', 22)}${ib('layers', 'Map layers', 'Layers', 'glass', 21)}${ib('reset', 'Return to settlement', 'Compass', 'glass', 22)}<div class="glass">${ib('zoom-in', 'Zoom in', 'Plus', '', 22)}${ib('zoom-out', 'Zoom out', 'Minus', '', 22)}</div></div>
 <div id="badge" hidden></div>`
}
