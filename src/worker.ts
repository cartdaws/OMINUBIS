import { advance } from './sim'
import { YEAR, copyWorld, type World } from './model'
import { Divergence, fingerprint, perform, slotOf, travel, type Entry, type Frame } from './journal'
import { unpack } from './storage'
import { upgrade } from './schema'
import { runTrial, type Outcome, type Trial } from './trials'

/** A plain skip, as earlier releases sent it. */
export type SkipRequest = { w: World; days: number }
/** A skip along a timeline: recorded acts happen on their days, and frames are sent back to keep. */
export type JournalSkip = {
  type: 'skip'
  w: World
  days: number
  entries: Entry[]
  applied: number
  interval: number
  lastFrame: number
}
export type Stored = { schema: number; data: Blob | World }
export type TravelRequest = {
  type: 'travel'
  record: Stored
  frame: Frame
  entries: Entry[]
  until: { day: number; applied: number }
  checks: Frame[]
}
export type TrialRequest = {
  type: 'trials'
  start: { world: World } | { record: Stored; frame: Frame }
  list: { id: number; trial: Trial }[]
}
export type SkipProgress = {
  done: number
  total: number
  w?: World
  applied?: number
  diverged?: { entry: number; reason: string }
}
export type WorkerReply =
  | ({ type?: undefined } & SkipProgress)
  | { type: 'frame'; frame: Omit<Frame, 'key'>; w: World }
  | { type: 'arrived'; w: World; applied: number }
  | { type: 'outcome'; id: number; outcome: Outcome }
  | { type: 'finished' }
  | { type: 'error'; message: string; damaged?: boolean }

const reply = (m: WorkerReply) => self.postMessage(m)

async function open(record: Stored) {
  return upgrade(await unpack(record.data), record.schema)
}

// Dedicated worker per task. The UI keeps the original world until the last
// message, so terminating the worker is an atomic cancellation.
self.onmessage = async ({
  data,
}: MessageEvent<SkipRequest | JournalSkip | TravelRequest | TrialRequest>) => {
  try {
    if (!('type' in data)) return plain(data)
    if (data.type === 'skip') return skip(data)
    if (data.type === 'travel') {
      const start = await open(data.record)
      const { w, applied } = travel(start, data.frame, data.entries, data.until, data.checks)
      return reply({ type: 'arrived', w, applied })
    }
    if (data.type === 'trials') {
      const start = 'world' in data.start ? data.start.world : await open(data.start.record)
      if ('frame' in data.start && fingerprint(start) !== data.start.frame.hash)
        throw new Divergence('The saved world this investigation starts from is damaged.', 0, 0)
      for (const { id, trial } of data.list) {
        const outcome = runTrial(copyWorld(start), trial)
        reply({ type: 'outcome', id, outcome })
      }
      return reply({ type: 'finished' })
    }
  } catch (error) {
    reply({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
      damaged: error instanceof Divergence,
    })
  }
}

function plain({ w, days: total }: SkipRequest) {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid skip duration')
  let last = performance.now()
  for (let done = 1; done <= total; done++) {
    advance(w, 1)
    if (done < total && performance.now() - last >= 150) {
      reply({ done, total })
      last = performance.now()
    }
  }
  reply({ done: total, total, w })
}

function skip({ w, days: total, entries, interval, lastFrame, applied: from }: JournalSkip) {
  let applied = from
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid skip duration')
  const end = w.day + total
  let last = performance.now(),
    framed = lastFrame
  const slots = new Set<string>()
  for (let done = 1; done <= total; done++) {
    advance(w, 1)
    while (applied < entries.length && entries[applied].day <= w.day) {
      try {
        if (entries[applied].day < w.day) throw new Error('The day of this act passed during the skip.')
        perform(w, entries[applied])
        applied++
      } catch (error) {
        // Stop where history parted ways, so a branch can begin there.
        const reason = error instanceof Error ? error.message : String(error)
        return reply({ done, total, w, applied, diverged: { entry: applied, reason } })
      }
    }
    if (w.day - framed >= interval && done < total) {
      // Only send frames the archive would keep once the skip ends.
      const slot = slotOf(w.day, end, YEAR)
      if (!slot || !slots.has(slot)) {
        if (slot) slots.add(slot)
        framed = w.day
        reply({ type: 'frame', frame: { day: w.day, applied, hash: fingerprint(w) }, w })
      }
    }
    if (done < total && performance.now() - last >= 150) {
      reply({ done, total })
      last = performance.now()
    }
  }
  reply({ done: total, total, w, applied })
}
