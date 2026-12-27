import assert from 'node:assert/strict'
import { test } from 'node:test'
import { follow } from '../public/intro/clock.js'

const STEP = 1 / 60
const playing = (currentTime, startedAt = 0) => ({ paused: false, seeking: false, currentTime, startedAt })

test('keeps going while the sound is still starting', () => {
  assert.equal(follow(3.2, STEP, playing(3, 3)), 3.2 + STEP)
})

test('never runs backwards when the sound is behind', () => {
  assert.ok(follow(3.2, STEP, playing(3)) > 3.2)
})

test('closes a small gap within a second', () => {
  let time = 3.3, sound = 3
  for (let i = 0; i < 60; i++) time = follow(time, STEP, playing(sound += STEP))
  assert.ok(Math.abs(time - sound) < 0.05)
})
