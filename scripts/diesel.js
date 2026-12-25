// Two seconds at 720 rpm with four combustion events per engine cycle.
// Sum decaying cylinder impulses with filtered intake noise, wrapping tails at the loop.
import { writeFileSync } from 'node:fs'
const rate = 24000,
  length = rate * 2,
  data = new Float32Array(length)
let seed = 84,
  air = 0
const random = () => (2 * (seed = (seed * 16807) % 2147483647)) / 2147483647 - 1
for (let i = 0; i < length; i++) {
  const t = i / rate
  air += 0.11 * (random() - air)
  data[i] = air * 0.38 + 0.04 * Math.sin(2 * Math.PI * 48 * t)
}
for (let beat = 0; beat < 48; beat++) {
  const amp = (1 + 0.12 * random()) * [1, 0.64, 0.91, 0.82][beat % 4]
  const offset = length + beat * 1000 + Math.round(19 * random())
  for (let j = 0; j < 4200; j++) {
    const t = j / rate,
      phase = 2 * Math.PI * t
    const kick = Math.sin(phase * (69 + 25 * Math.exp(-t * 127))) + 0.5 * Math.sin(phase * 117)
    const rattle = 0.26 * random() + 0.22 * Math.sin(phase * 480)
    data[(offset + j) % length] += amp * (kick * Math.exp(-42 * t) + rattle * Math.exp(-184 * t))
  }
}
const wave = Buffer.alloc(44 + length * 2)
wave.write('RIFF')
wave.writeUInt32LE(wave.length - 8, 4)
wave.write('WAVEfmt ', 8)
wave.writeUInt32LE(16, 16)
wave.writeUInt16LE(1, 20)
wave.writeUInt16LE(1, 22)
wave.writeUInt32LE(rate, 24)
wave.writeUInt32LE(rate * 2, 28)
wave.writeUInt16LE(2, 32)
wave.writeUInt16LE(16, 34)
wave.write('data', 36)
wave.writeUInt32LE(length * 2, 40)
data.forEach((x, i) => wave.writeInt16LE(Math.round(Math.tanh(x) * 31500), 44 + i * 2))
writeFileSync('public/assets/audio/diesel.wav', wave)
