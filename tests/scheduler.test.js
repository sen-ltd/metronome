import { test } from "node:test";
import assert from "node:assert/strict";
import { createScheduler } from "../scheduler.js";

function fakeCtx(startAt = 0) {
  return { currentTime: startAt };
}

function fakeTimer() {
  const state = { cb: null, handle: 1 };
  return {
    setIntervalFn: (cb) => { state.cb = cb; return state.handle; },
    clearIntervalFn: () => { state.cb = null; },
    fire: () => state.cb && state.cb(),
    running: () => state.cb !== null,
  };
}

test("schedules the first beat shortly after start", () => {
  const ctx = fakeCtx(10);
  const timer = fakeTimer();
  const beats = [];
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 120,
    beatsPerBar: 4,
    onBeat: (b) => beats.push(b),
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();
  assert.equal(beats.length, 1);
  assert.equal(beats[0].beat, 0);
  // First beat queued inside the lookahead window, ≥ start offset
  assert.ok(beats[0].time >= 10.05 - 1e-9);
  assert.ok(beats[0].time < 10.05 + 0.1 + 1e-9);
});

test("advancing currentTime queues subsequent beats at the right cadence", () => {
  const ctx = fakeCtx(0);
  const timer = fakeTimer();
  const beats = [];
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 120, // 0.5s per beat
    beatsPerBar: 4,
    onBeat: (b) => beats.push(b),
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();
  beats.length = 0;
  // Advance 2 seconds — should queue 4 beats (every 0.5s within lookahead)
  sched._advance(2);
  assert.ok(beats.length >= 4, `expected ≥4 beats, got ${beats.length}`);
  // Gaps should be exactly secondsPerBeat
  for (let i = 1; i < beats.length; i++) {
    const gap = beats[i].time - beats[i - 1].time;
    assert.ok(Math.abs(gap - 0.5) < 1e-9, `gap ${gap} ≠ 0.5`);
  }
});

test("beat index wraps on beatsPerBar", () => {
  const ctx = fakeCtx(0);
  const timer = fakeTimer();
  const beats = [];
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 240, // 0.25s per beat
    beatsPerBar: 3,
    onBeat: (b) => beats.push(b),
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();
  sched._advance(2.0);
  const indices = beats.map((b) => b.beat);
  assert.ok(indices.length >= 6, `need ≥6 beats, got ${indices.length}`);
  assert.deepEqual(indices.slice(0, 6), [0, 1, 2, 0, 1, 2]);
});

test("setBpm changes cadence for subsequent beat gaps", () => {
  const ctx = fakeCtx(0);
  const timer = fakeTimer();
  const beats = [];
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 60, // 1s per beat
    beatsPerBar: 4,
    onBeat: (b) => beats.push(b),
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();                    // queues beat 0 at t=0.05, next=1.05
  sched._advance(0.05);             // t=0.05; nothing new queued
  sched.setBpm(120);                // 0.5s per beat from now on
  sched._advance(3.0);              // plenty of time to queue several beats
  // Keep only beats that landed after the bpm change (time > 1.0 → excludes the first)
  const postChange = beats.filter((b) => b.time > 1.0);
  assert.ok(postChange.length >= 3, `need ≥3 post-change beats, got ${postChange.length}`);
  for (let i = 1; i < postChange.length; i++) {
    const gap = postChange[i].time - postChange[i - 1].time;
    assert.ok(Math.abs(gap - 0.5) < 1e-9, `after setBpm gap should be 0.5, got ${gap}`);
  }
});

test("setBeatsPerBar clamps the active beat index", () => {
  const ctx = fakeCtx(0);
  const timer = fakeTimer();
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 240,
    beatsPerBar: 4,
    onBeat: () => {},
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();
  sched._advance(0.8); // likely queued beats; index could be 3
  sched.setBeatsPerBar(2);
  const peek = sched._peek();
  assert.ok(peek.beat < 2, `beat index ${peek.beat} should be < 2 after clamp`);
  assert.equal(peek.beatsPerBar, 2);
});

test("stop clears the timer", () => {
  const ctx = fakeCtx(0);
  const timer = fakeTimer();
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 120,
    beatsPerBar: 4,
    onBeat: () => {},
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();
  assert.equal(timer.running(), true);
  sched.stop();
  assert.equal(timer.running(), false);
});

test("start always begins a bar at beat 0", () => {
  const ctx = fakeCtx(0);
  const timer = fakeTimer();
  const firstBeats = [];
  const sched = createScheduler({
    audioCtx: ctx,
    bpm: 120,
    beatsPerBar: 4,
    onBeat: (b) => firstBeats.push(b),
    setIntervalFn: timer.setIntervalFn,
    clearIntervalFn: timer.clearIntervalFn,
  });
  sched.start();
  sched._advance(2.5);    // emit beats 0,1,2,3,0,1 (wraps)
  sched.stop();
  const before = firstBeats.length;
  ctx.currentTime = 10;   // big gap, like the user pressed stop then start later
  sched.start();
  // The very first beat after restart should be beat 0 again.
  assert.equal(firstBeats[before].beat, 0);
});
