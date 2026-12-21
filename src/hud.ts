import { ib, icon, btn, command, type Icon } from './ui'

// Original 32-unit sprite artwork for the six main tools.
const sprites = {
  World: `<circle cx="16" cy="16" r="14" fill="#195eaf"/><circle cx="15" cy="15" r="13" fill="#319bec"/><circle cx="13" cy="13" r="10.7" fill="#73dcfc"/><path fill="#358049" d="M4 13h5v4h6v3h4v4h-4v5H9v-4H6v-4H4zM12 3h9v3h5v3h3v7h-6v-4h-4v2h-4V9h-4z"/><path fill="#83c84c" d="M3 12h5v3h5v3h5v4h-5v5H9v-4H6v-4H3zM12 3h8v2h5v3h3v6h-4v-4h-6v2h-3V8h-4zM22 20h5v3h-5z"/><path fill="#d6f787" d="M4 12h4v3H4zM11 4h7v3h-7zM9 16h4v2H9z"/><circle cx="16" cy="16" r="14" fill="none" stroke="#ffe3a0" stroke-width="1.2"/><path fill="#fff" opacity=".7" d="M6 9h4v2H6zM9 7h3v2H9z"/>`,
  People: `<path fill="#723f36" d="M13 6h3V3h7v2h3v4h2v12H12z"/><path fill="#e7a05c" d="M16 9h9v8h-2v4h-6v-4h-2z"/><path fill="#ffe1ad" d="M16 10h6v7h-6z"/><path fill="#b36ddb" d="M18 19h8v2h3v6H16z"/><path fill="#764478" d="M26 23h3v4h-3z"/><path fill="#251e26" d="M18 11h1.6v2H18zm5 0h1.6v2H23z"/><path fill="#88422a" d="M4 11h2V8h9v2h3v9H4z"/><path fill="#ffd199" d="M6 14h6v-2h4v9h-2v2H8v-3H6z"/><path fill="#bf6845" d="M15 17h2v4h-2zm-4 3h4v3h-4z"/><path fill="#362024" d="M8 16h1.7v2H8zm5 0h1.7v2H13z"/><path fill="#389ad7" d="M5 22h11v2h3v5H2v-5h3z"/><path fill="#87dfff" d="M5 22h4v2H5zm-3 2h3v5H2z"/><path fill="#ffb850" d="M6 8h8v2H6zm-2 3h5v2H4zm12-8h7v2h-7z"/>`,
  Powers: `<path fill="#443896" d="m16 0 4 10 11-3-7 10 6 8-10-1-4 8-4-8-11 2 7-10-6-8 10 2z"/><path fill="#b787fc" d="m16 1 1 10 8-2-5 9 7 5-9-2-2 9-3-10-11 4 9-10-6-6 8 3z"/><path fill="#ffae36" d="M18 2h8l-8 11h6L8 31l4-13H6z"/><path fill="#fff6b2" d="M18 2h5l-9 13h6L10 27l5-11H8z"/><path fill="#fff" d="m5 0 1.1 3.8L10 5 6 6 5 10 4 6 0 5 4 4zm22 15 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>`,
  Build: `<path fill="#9c5b39" d="M4 14h25v14H4z"/><path fill="#f8c581" d="M5 16h22v10H5z"/><path fill="#fff1b7" d="m6 17 8-8 7 8v9H6z"/><path fill="#92562e" d="M19 5h3v15h-3zM5 17h2v10H5zm13 0h2v10h-2zM10 19h5v8h-5z"/><path fill="#602b28" d="M1 15h3v-3h3V9h3V6h11v2h3v3h3v3h3v4h-9l-8-8-8 8H1z"/><path fill="#d55138" d="M2 14h3v-3h3V8h3V5h11v3h3v3h3v3h2v2h-9L13 8l-8 8H2z"/><path fill="#ff9a51" d="M11 5h11v2H11zM8 8h4v2H8zm-3 3h4v2H5zm-3 3h4v2H2z"/><path fill="#397696" d="M11 13h3v3h-3zm11 7h3v4h-3z"/><path fill="#8ecd5a" d="M1 25h3v-3h2v4h3v3H1zm21 1h4v-3h4v6h-8z"/>`,
  Faith: `<path fill="#7a3f12" d="M14 0h4v5h-4zM14 27h4v5h-4zM0 14h5v4H0zM27 14h5v4h-5zM4 4h4v4H4zM24 4h4v4h-4zM4 24h4v4H4zM24 24h4v4h-4z"/><path fill="#ffcf5c" d="M14 1h4v3h-4zM14 28h4v3h-4zM1 14h3v4H1zM28 14h3v4h-3zM5 5h3v3H5zM24 5h3v3h-3zM5 24h3v3H5zM24 24h3v3h-3z"/><circle cx="16" cy="16" r="10" fill="#b4601c"/><circle cx="16" cy="16" r="9" fill="#ffb52e"/><circle cx="15" cy="15" r="7.4" fill="#ffdf7e"/><path fill="#fffbe6" d="M7 16l4-4h10l4 4-4 4H11z"/><circle cx="16" cy="16" r="3.8" fill="#2f7fd0"/><circle cx="16" cy="16" r="1.9" fill="#142b52"/><path fill="#fff" d="M14 13h2v2h-2z"/>`,
  History: `<path fill="#85452e" d="M6 2h22v2h2v7h-5v16h-2v3H3v-2H1v-7h5z"/><path fill="#d39751" d="M5 5h24v5h-6v16H5z"/><path fill="#ffe4a2" d="M7 3h19v2h-3v20h-5v3H7z"/><path fill="#fff0be" d="M7 3h4v17H7z"/><path fill="#b46d3a" d="M10 8h10v2H10zm0 4h8v2h-8zm0 4h7v2h-7z"/><path fill="#f0b765" d="M2 22h16v5h3v2H4v-2H2z"/><path fill="#fff1a8" d="M2 22h15v2H2z"/><path fill="#bd3432" d="M20 22h5v9l-2-2-3 2z"/><circle cx="22.5" cy="21" r="4.5" fill="#e95434" stroke="#a23826"/><path fill="#ffd179" d="M21 19h3v3h-3z"/>`,
}
export const sprite = (name: keyof typeof sprites) =>
  `<svg class="sprite" aria-hidden="true" viewBox="0 0 32 32">${sprites[name]}</svg>`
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
  return `<button id="brand" data-do="worlds" class="glass" title="New world, saves and timelines"><img src="/eye.svg" alt=""><span><strong>OMINUBIS</strong><span id="worldName"></span></span>${icon('ChevronDown', 16)}</button>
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
 <div id="status"><div class="glass" id="counts"><button data-do="people" title="Population">${icon('Users', 19)}<b id="population"></b></button><button data-do="world" title="Stored food">${icon('Wheat', 19)}<b id="food"></b></button><button data-do="world" title="Mean divine opinion, −100 to +100">${icon('Sparkles', 19)}<b id="faith"></b></button></div><div class="glass" id="settings">${ib('audio', 'Sound', 'VolumeX')}${ib('settings', 'Settings', 'Settings', '', 21)}</div></div>
 <nav id="tools" class="glass">${(Object.keys(sprites) as (keyof typeof sprites)[]).map((n) => `<button data-do="${n.toLowerCase()}">${sprite(n)}${n}</button>`).join('')}</nav>
 <div id="events" class="glass"></div>
 <div id="divinity"><button id="news" class="chip" data-do="news" hidden>${icon('Sparkles', 16)}<span>New things to try: towns, faith, a human life</span></button><form id="command" class="glass">
 <button type="button" data-do="powers" title="Divine powers" aria-label="Divine powers">${icon('Sparkles', 25)}</button><input id="words" placeholder="Say what you want…" aria-label="Divine command" maxlength="160" autocomplete="off"><button title="Preview command" aria-label="Preview command" class="gold">${icon('ArrowUp', 21)}</button></form>
 <div id="quick">${quick(true)}</div></div>
 <div id="orbitGuide">${icon('Orbit', 17)}<span>Drag to rotate</span><b>·</b><span>Zoom in to explore</span></div>
 <div id="camera">${ib('globe', 'Toggle planet view (G)', 'Globe', 'glass', 22)}${ib('layers', 'Map layers', 'Layers', 'glass', 21)}${ib('reset', 'Return to settlement', 'Compass', 'glass', 22)}<div class="glass">${ib('zoom-in', 'Zoom in', 'Plus', '', 22)}${ib('zoom-out', 'Zoom out', 'Minus', '', 22)}</div></div>
 <div id="badge" hidden></div>`
}
