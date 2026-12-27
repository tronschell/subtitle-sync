import { FFT } from './fft.js'

const STEP = 0.032
const RATES = [23.976, 24, 25]
const RATIOS = [1, ...RATES.flatMap((from) => RATES.filter((to) => to !== from).map((to) => from / to))]

const centered = (values) => {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length
  return values.map((v) => v - mean)
}

const pattern = (lines, ratio) => {
  const length = Math.ceil((lines.reduce((end, l) => Math.max(end, l.end), 0) * ratio) / STEP) + 2
  const values = new Float64Array(length)
  for (const { start, end } of lines) values.fill(1, Math.max(0, Math.round((start * ratio) / STEP)), Math.max(0, Math.round((end * ratio) / STEP)))
  return centered(values)
}

export function align(speech, lines, { maxOffset = 600 } = {}) {
  const noMatch = { ratio: 1, offset: 0, score: 0, confidence: 0 }
  // A constant (or empty) speech trace has no timing information to correlate.
  if (speech.every((v) => v === speech[0])) return noMatch
  const patterns = RATIOS.map((ratio) => ({ ratio, values: pattern(lines, ratio) }))
  const fft = new FFT(speech.length + Math.max(...patterns.map((p) => p.values.length)))
  const heard = fft.forward(centered(speech))
  const reach = Math.min(Math.floor(maxOffset / STEP), fft.size / 2 - 1)
  const apart = Math.ceil(2 / STEP)
  let best = null
  for (const { ratio, values } of patterns) {
    const scores = fft.correlate(heard, fft.forward(values))
    const at = (shift) => scores[(shift + fft.size) % fft.size]
    let peak = -reach
    for (let shift = -reach; shift <= reach; shift++) if (at(shift) > at(peak)) peak = shift
    const score = at(peak)
    if (!Number.isFinite(score) || score <= 0 || (best && score <= best.score)) continue
    let second = 0
    for (let shift = -reach; shift <= reach; shift++) if (Math.abs(shift - peak) > apart) second = Math.max(second, at(shift))
    best = { ratio, offset: peak * STEP, score, confidence: Math.max(0, 1 - second / score) }
  }
  return best ?? noMatch
}
