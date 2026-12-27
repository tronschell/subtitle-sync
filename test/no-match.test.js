import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { align } from '../src/align.js'

const step = 0.032
const lines = [20, 67, 170, 205, 311, 422, 550, 590].map((at, i) => ({
  start: at * step, end: (at + 7 + (i * 11) % 24) * step
}))

for (const [name, signal] of [
  ['empty', new Float64Array(0)],
  ['zero', new Float64Array(800)],
  ['constant', new Float64Array(800).fill(0.1)],
]) {
  test(name + ' speech does not identify a match', () => {
    assert.deepEqual(align(signal, lines), { ratio: 1, offset: 0, score: 0, confidence: 0 })
  })
}

test('zero-width subtitle ranges do not identify a match', () => {
  const signal = Float64Array.from({ length: 800 }, (_, i) => i % 2)
  const emptyRanges = lines.map(({ start }) => ({ start, end: start }))
  assert.deepEqual(align(signal, emptyRanges), { ratio: 1, offset: 0, score: 0, confidence: 0 })
})

test('a varying speech signal still identifies the known shift', () => {
  const signal = new Float64Array(800)
  for (const { start, end } of lines) signal.fill(1, Math.round(start / step) + 40, Math.round(end / step) + 40)
  const result = align(signal, lines)
  assert.equal(result.ratio, 1)
  assert.ok(Math.abs(result.offset - 40 * step) < 1e-10)
  assert.ok(result.confidence >= 0.35 && result.confidence <= 1)
})

test('CLI refuses to write when the decoder supplies no complete speech frames', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'subtitle-no-match-'))
  try {
    // A deterministic decoder stub: exits successfully with no PCM bytes.
    writeFileSync(join(dir, 'ffmpeg'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    const subtitles = join(dir, 'sample.srt')
    const output = join(dir, 'output.srt')
    const stamp = (i) => '00:00:' + String(i).padStart(2, '0') + ',000'
    writeFileSync(subtitles, Array.from({ length: 20 }, (_, i) => `${i + 1}\n${stamp(i * 2)} --> ${stamp(i * 2 + 1)}\nExample\n`).join('\n'))
    const cli = fileURLToPath(new URL('../bin/subtitle-sync.js', import.meta.url))
    const result = spawnSync(process.execPath, [cli, 'unused-video', subtitles, output], {
      env: { ...process.env, PATH: dir + delimiter + process.env.PATH }, encoding: 'utf8'
    })
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.match(result.stderr, /No clear match, nothing written/)
    assert.equal(existsSync(output), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
