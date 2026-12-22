import { localRainfall } from './sim'
import { deltaX, gridDistance } from './civ'
import { clamp, type Point, type World } from './model'

// Procedural score, wind, droplets and settlement bells. Audio has no effect on world randomness.
export class Sound {
  private ctx?: AudioContext
  private master?: GainNode
  private filter?: BiquadFilterNode
  private wind?: GainNode
  /** The voice of a disaster: low for the ground, high for wind and rain. */
  private fury?: { filter: BiquadFilterNode; gain: GainNode }
  private noise?: AudioBuffer
  private lit = false
  private next = 0
  private beat = 0
  private event?: object
  enabled = false
  toggle() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      const master = (this.master = c.createGain())
      master.connect(c.destination)
      master.gain.value = 0.001
      const source = c.createBufferSource()
      source.buffer = c.createBuffer(1, 3 * c.sampleRate, c.sampleRate)
      const track = source.buffer.getChannelData(0)
      for (let i = 0; i < track.length; i++) track[i] = Math.random() * 2 - 1
      const f = (this.filter = c.createBiquadFilter())
      f.type = 'lowpass'
      f.frequency.value = 600
      const wind = (this.wind = c.createGain())
      wind.gain.value = 0.05
      source.connect(f).connect(wind).connect(master)
      source.loop = true
      this.noise = source.buffer
      const filter = c.createBiquadFilter(),
        gain = c.createGain()
      filter.type = 'lowpass'
      filter.frequency.value = 200
      gain.gain.value = 0
      source.connect(filter).connect(gain).connect(master)
      this.fury = { filter, gain }
      source.start()
    }
    this.enabled = !this.enabled
    void this.ctx.resume()
    this.master!.gain.setTargetAtTime(this.enabled ? 0.5 : 0, this.ctx.currentTime, 0.1)
  }
  private tone(hz: number, level: number, length: number, delay = 0, pan = 0) {
    const c = this.ctx!,
      t = c.currentTime + delay
    const osc = c.createOscillator(),
      gain = c.createGain(),
      panner = c.createStereoPanner()
    osc.frequency.value = hz
    panner.pan.value = pan
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(level, t + Math.min(0.7, length * 0.09))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(gain).connect(panner).connect(this.master!)
    osc.start(t)
    osc.stop(t + length + 0.05)
  }
  /** A clap of thunder, or something very large landing. */
  private boom(level: number) {
    const c = this.ctx!,
      t = c.currentTime,
      source = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      gain = c.createGain()
    source.buffer = this.noise!
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(1400, t)
    filter.frequency.exponentialRampToValueAtTime(70, t + 1.4)
    gain.gain.setValueAtTime(0.9 * level, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.2)
    source.connect(filter).connect(gain).connect(this.master!)
    source.start(t, Math.random())
    source.stop(t + 2.3)
  }
  update(w: World, center: Point, zoom: number, fury?: { roar: number; pitch: number; flash: number }) {
    const c = this.ctx
    if (!c || !this.enabled) return
    if (fury) {
      const lit = fury.flash > 0.12
      if (lit && !this.lit) this.boom(clamp(0.3 + fury.flash))
      this.lit = lit
      // Low sounds are heard as quieter than they are.
      const level = 0.5 * fury.roar * (fury.pitch < 250 ? 1.8 : fury.pitch > 1200 ? 0.5 : 1)
      this.fury!.gain.gain.setTargetAtTime(level, c.currentTime, 0.18)
      this.fury!.filter.frequency.setTargetAtTime(fury.pitch, c.currentTime, 0.25)
    }
    const local = clamp(zoom / 4)
    const v = w.villages.find((p) => gridDistance(w, p, center) < 9)
    const rain = zoom > 0.58 && localRainfall(w, center.x, center.z)
    if (this.event !== w.events[0]) {
      const kind = w.events[0]?.kind
      if (this.event && ['divine', 'birth', 'discovery'].includes(kind))
        [440, 659, 880].forEach((hz, i) => this.tone(hz, 0.05, 2, i * 0.15))
      this.event = w.events[0]
    }
    if (c.currentTime < this.next) return
    this.next = c.currentTime + 1.6
    this.filter!.frequency.setTargetAtTime(rain ? 3600 : 350 + Math.random() * 500, c.currentTime, 0.35)
    this.wind!.gain.setTargetAtTime(rain ? 0.16 : 0.045 + local * 0.03, c.currentTime, 0.4)
    const root = [146.83, 110, 130.81, 98][Math.floor(this.beat / 4) % 4]
    if (this.beat % 4 === 0)
      [1, 1.5, 2, 3].forEach((s, i) =>
        this.tone(root * s, 0.075 - i * 0.012, 10, i * 0.4, (i - 1.5) * 0.3)
      )
    const pan = v ? clamp(deltaX(w, center.x, v.x) / 8, -1, 1) : 0
    this.tone(
      root * [3, 4, 4.5, 6, 8][Math.floor(Math.random() * 5)],
      v ? 0.025 + local * 0.04 : 0.02,
      3,
      0,
      pan
    )
    if (local > 0.45 && !rain && Math.random() < 0.42) {
      const f = 1400 + Math.random() * 500
      this.tone(f, 0.018, 0.15, 0.25, 0.55)
      this.tone(f * 1.2, 0.012, 0.2, 0.38, 0.55)
    }
    this.beat++
  }
}
