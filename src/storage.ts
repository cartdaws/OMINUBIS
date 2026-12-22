import type { World } from './model'
import type { Timeline } from './journal'
import { WORLD_SCHEMA, upgrade } from './schema'

export interface SaveInfo {
  id: string
  label: string
  day: number
  population: number
  time: number
}

type Store = 'catalog' | 'snapshots' | 'timelines' | 'frames'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ominubis', 2)
    let blocked = false
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result
      if (oldVersion < 1) {
        // Separate store avoids decoding all worlds when browsing the timeline.
        db.createObjectStore('catalog', { keyPath: 'id' })
        db.createObjectStore('snapshots')
      }
      if (oldVersion < 2) {
        // Timelines are small: acts, frame keys and fingerprints. Frames hold whole worlds.
        db.createObjectStore('timelines', { keyPath: 'id' })
        db.createObjectStore('frames')
      }
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Close other OMINUBIS tabs to upgrade your saves.'))
    }
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

/** Changes to several stores commit together. Report success only on transaction completion. */
async function transaction<T>(
  stores: Store[],
  write: boolean,
  operation: (...stores: IDBObjectStore[]) => IDBRequest<T> | void
): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, write ? 'readwrite' : 'readonly')
      tx.onabort = () => reject(tx.error ?? new Error('World storage transaction aborted.'))
      try {
        const request = operation(...stores.map((s) => tx.objectStore(s)))
        tx.oncomplete = () => resolve(request ? request.result : (undefined as T))
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {
    db.close()
  }
}

const key = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join('')

export async function save(w: World, label: string, id?: string): Promise<string> {
  // Capture before awaiting the database so the caller can immediately advance or branch the world.
  const world = structuredClone(w)
  const name = id ?? key()
  const entry: SaveInfo = {
    id: name,
    label: label.trim() || w.config.name,
    day: w.day,
    population: w.people.length,
    time: Date.now(),
  }
  await transaction(['catalog', 'snapshots'], true, (catalog, snapshots) => {
    catalog.put(entry)
    return snapshots.put({ schema: WORLD_SCHEMA, world }, name)
  })
  return name
}

export async function load(id: string): Promise<World> {
  const record = await transaction<{ schema: number; world: World } | undefined>(
    ['snapshots'],
    false,
    (snapshots) => snapshots.get(id)
  )
  if (!record) throw new Error('This save no longer exists.')
  return upgrade(record.world, record.schema)
}

export async function list(): Promise<SaveInfo[]> {
  const info: SaveInfo[] = await transaction(['catalog'], false, (catalog) => catalog.getAll())
  return info.sort((a, b) => b.time - a.time)
}

export async function remove(id: string): Promise<void> {
  await transaction(['catalog', 'snapshots'], true, (catalog, snapshots) => {
    catalog.delete(id)
    return snapshots.delete(id)
  })
}

// Timelines and frames. A frame is stored compressed where the browser can compress,
// which shrinks a planet from about 8 MB to well under 1 MB.

export async function putTimeline(t: Timeline) {
  const copy = structuredClone(t)
  await transaction(['timelines'], true, (timelines) => timelines.put(copy))
}
export async function timelines(): Promise<Timeline[]> {
  return transaction(['timelines'], false, (timelines) => timelines.getAll())
}
export async function dropTimelines(ids: string[]) {
  await transaction(['timelines'], true, (timelines) => {
    for (const id of ids) timelines.delete(id)
  })
}

type FrameRecord = { schema: number; version: string; data: Blob | World }
export async function pack(w: World): Promise<Blob | World> {
  if (typeof CompressionStream === 'undefined') return w
  const stream = new Blob([JSON.stringify(w)]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).blob()
}
export async function unpack(data: Blob | World): Promise<World> {
  if (!(data instanceof Blob)) return data
  const stream = data.stream().pipeThrough(new DecompressionStream('gzip'))
  return JSON.parse(await new Response(stream).text())
}
export async function putFrame(name: string, w: World, version: string) {
  const record: FrameRecord = { schema: WORLD_SCHEMA, version, data: await pack(w) }
  await transaction(['frames'], true, (frames) => frames.put(record, name))
}
/** A frame as stored, for a worker to unpack and upgrade off the main thread. */
export async function frameRecord(name: string): Promise<FrameRecord> {
  const record = await transaction<FrameRecord | undefined>(['frames'], false, (frames) =>
    frames.get(name)
  )
  if (!record)
    throw new Error('A saved moment of this timeline is missing. Prune or delete the timeline.')
  return record
}
export async function getFrame(name: string): Promise<World> {
  const record = await frameRecord(name)
  return upgrade(await unpack(record.data), record.schema)
}
export async function dropFrames(names: string[]) {
  if (!names.length) return
  await transaction(['frames'], true, (frames) => {
    for (const name of names) frames.delete(name)
  })
}
export async function frameKeys(): Promise<string[]> {
  return transaction(['frames'], false, (frames) => frames.getAllKeys() as IDBRequest<string[]>)
}

/** How much of the browser's allowance this site uses, where the browser says. */
export async function usage() {
  const e = await navigator.storage?.estimate?.().catch(() => undefined)
  return e && e.usage !== undefined ? { used: e.usage, quota: e.quota ?? 0 } : undefined
}
