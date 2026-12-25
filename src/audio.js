// Engine firing rate follows vehicle speed. Sound starts on the first gesture.
let ctx,
  out,
  sample,
  engines = []
let muted = localStorage.getItem('muted') === 'yes'
export const audible = () => !muted
export function sound() {
  muted = !muted
  localStorage.setItem('muted', muted ? 'yes' : 'no')
  if (out) out.gain.value = muted ? 0 : 0.3
}
export function click() {
  if (!window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext()
    fetch('/assets/audio/diesel.wav')
      .then((res) => res.arrayBuffer())
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => (sample = buffer))
      .catch(() => {})
    out = ctx.createGain()
    out.gain.value = muted ? 0 : 0.3
    out.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume()
  const osc = ctx.createOscillator(),
    gain = ctx.createGain(),
    t = ctx.currentTime
  osc.type = 'triangle'
  osc.frequency.value = 510
  osc.frequency.exponentialRampToValueAtTime(210, t + 0.07)
  gain.gain.value = 0.21
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085)
  osc.connect(gain).connect(out)
  osc.start()
  osc.stop(t + 0.09)
}
export function motors(players, paused) {
  if (!out) return
  for (let i = 0; i < 2; i++) {
    const v = players[i]?.vehicle
    if (!engines[i] && v && sample) {
      const osc = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain(),
        pan = ctx.createStereoPanner()
      osc.loop = true
      osc.buffer = sample
      filter.frequency.value = 1380
      gain.gain.value = 0
      osc.connect(filter).connect(gain).connect(pan).connect(out)
      osc.start()
      engines[i] = { osc, filter, gain, pan }
    }
    const e = engines[i]
    if (!e) continue
    const rpm = Math.abs(v?.speed || 0)
    if (v && !paused && e.last === v.id && e.down !== v.down) {
      const hydraulic = ctx.createOscillator(),
        volume = ctx.createGain(),
        t = ctx.currentTime
      hydraulic.type = 'triangle'
      hydraulic.frequency.value = v.down ? 285 : 140
      hydraulic.frequency.exponentialRampToValueAtTime(v.down ? 74 : 310, t + 0.3)
      volume.gain.value = 0.14
      volume.gain.exponentialRampToValueAtTime(0.002, t + 0.37)
      hydraulic.connect(volume).connect(e.pan)
      hydraulic.start()
      hydraulic.stop(t + 0.38)
    }
    e.down = v?.down
    e.last = v?.id
    e.pan.pan.value = players.length === 1 ? 0 : i ? 0.55 : -0.55
    e.osc.playbackRate.setTargetAtTime(
      1 + i * 0.04 + rpm * 0.113 + (v?.down ? 0.25 : 0),
      ctx.currentTime,
      0.16,
    )
    e.gain.gain.setTargetAtTime(!v || paused ? 0 : 0.22 + rpm * 0.012, ctx.currentTime, 0.08)
    e.filter.frequency.setTargetAtTime(1250 + rpm * 130, ctx.currentTime, 0.1)
  }
}
