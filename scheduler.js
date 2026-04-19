// Lookahead scheduler for Web Audio metronomes.
//
// Background: setInterval-driven metronomes audibly drift because the JS
// timer has no relationship with the audio clock. Pattern borrowed from
// Chris Wilson's "A Tale of Two Clocks" — keep a `nextBeatTime` on the
// audio clock, poll on a cheap JS timer, and queue up any beats that fall
// within the lookahead window.
//
// Exposed as a factory so it can be unit-tested against a fake AudioContext.

export function createScheduler({
  audioCtx,
  bpm,
  beatsPerBar,
  onBeat,
  lookaheadMs = 25,      // how often the JS timer wakes up
  scheduleAheadSec = 0.1, // how far ahead of currentTime we queue beats
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
}) {
  let state = {
    bpm,
    beatsPerBar,
    beat: 0,
    nextBeatTime: 0,
    timer: null,
  };

  function secondsPerBeat() {
    return 60 / state.bpm;
  }

  function tick() {
    while (state.nextBeatTime < audioCtx.currentTime + scheduleAheadSec) {
      onBeat({ beat: state.beat, time: state.nextBeatTime });
      state.nextBeatTime += secondsPerBeat();
      state.beat = (state.beat + 1) % state.beatsPerBar;
    }
  }

  return {
    start() {
      state.beat = 0;
      state.nextBeatTime = audioCtx.currentTime + 0.05;
      tick();
      state.timer = setIntervalFn(tick, lookaheadMs);
    },
    stop() {
      if (state.timer != null) {
        clearIntervalFn(state.timer);
        state.timer = null;
      }
    },
    setBpm(next) {
      state.bpm = next;
    },
    setBeatsPerBar(n) {
      state.beatsPerBar = n;
      if (state.beat >= n) state.beat = 0;
    },
    // Test hooks
    _peek() {
      return { ...state };
    },
    _advance(dtSec) {
      audioCtx.currentTime += dtSec;
      tick();
    },
  };
}
