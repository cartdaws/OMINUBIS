import type { World } from './model'

export interface SaveInfo {
  id: string
  label: string
  day: number
  population: number
  time: number
}

const schema = 1

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('ominubis', 1)
    let blocked = false
    request.onupgradeneeded = () => {
      const db = request.result
      // Separate store avoids decoding all worlds when browsing the timeline.
      db.createObjectStore('catalog', { keyPath: 'id' })
      db.createObjectStore('snapshots')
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

/** Catalog changes and snapshots commit together. Report success only on transaction completion. */
async function transaction<T>(
  write: boolean,
  operation: (catalog: IDBObjectStore, snapshots: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['catalog', 'snapshots'], write ? 'readwrite' : 'readonly')
      tx.onabort = () => reject(tx.error ?? new Error('World storage transaction aborted.'))
      try {
        const request = operation(tx.objectStore('catalog'), tx.objectStore('snapshots'))
        tx.oncomplete = () => resolve(request.result)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    })
  } finally {
    db.close()
  }
}

export async function save(w: World, label: string, id?: string): Promise<string> {
  // Capture before awaiting the database so the caller can immediately advance or branch the world.
  const world = structuredClone(w)
  const key =
    id ??
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join(
      ''
    )
  const entry: SaveInfo = {
    id: key,
    label: label.trim() || w.config.name,
    day: w.day,
    population: w.people.length,
    time: Date.now(),
  }
  await transaction(true, (catalog, snapshots) => {
    catalog.put(entry)
    return snapshots.put({ schema, world }, key)
  })
  return key
}

export async function load(id: string): Promise<World> {
  const record = await transaction(false, (_, snapshots) => snapshots.get(id))
  if (!record) throw new Error('This save no longer exists.')
  if (record.schema !== schema) throw new Error('This save uses an unsupported world format.')
  return record.world
}

export async function list(): Promise<SaveInfo[]> {
  const info: SaveInfo[] = await transaction(false, (catalog) => catalog.getAll())
  return info.sort((a, b) => b.time - a.time)
}

export async function remove(id: string): Promise<void> {
  await transaction(true, (catalog, snapshots) => {
    catalog.delete(id)
    return snapshots.delete(id)
  })
}
