import { advance } from './sim'
import type { World } from './model'

export type SkipRequest = { w: World; days: number }
export type SkipProgress = { done: number; total: number; w?: World }

// Dedicated worker per skip. The UI keeps the original snapshot until the last
// message, so terminating the worker is an atomic cancellation.
self.onmessage = ({ data: { w, days: total } }: MessageEvent<SkipRequest>) => {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid skip duration')
  let last = performance.now()
  for (let done = 1; done <= total; done++) {
    advance(w, 1)
    if (done < total && performance.now() - last >= 150) {
      self.postMessage({ done, total } satisfies SkipProgress)
      last = performance.now()
    }
  }
  self.postMessage({ done: total, total, w } satisfies SkipProgress)
}
