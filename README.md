# metronome

A minimal web metronome scheduled against **`AudioContext.currentTime`** — not `setTimeout`. No framework, no audio samples; the click is a short square-wave burst synthesised on the fly.

The scheduling pattern is the classic Chris Wilson ["A Tale of Two Clocks"](https://web.dev/articles/audio-scheduling): a cheap JS timer (`setInterval` @ 25 ms) polls, and any beat whose audio-clock timestamp falls inside a 100 ms lookahead is pre-queued on the audio graph with `oscillator.start(time)`. The result is drift-free timing — the Web Audio engine renders samples at exactly the requested time, regardless of jitter in the JS event loop.

## Run locally

```sh
npm run serve        # python3 -m http.server 8080
# open http://localhost:8080
```

The app is static — three files (`index.html`, `style.css`, `script.js`) plus `scheduler.js`. No build step, no bundler.

## Features

- **BPM 30–300** — number input, slider, `+/−` buttons, keyboard.
- **Time signatures** — 2/4, 3/4, 4/4, 5/4, 6/8, 7/8.
- **Accent beat 1** — bright tone (1500 Hz) on downbeat, plain (1000 Hz) elsewhere. Toggleable.
- **Tap tempo** — rolling average of the last 4 tap intervals; auto-expires after 2.5 s of silence.
- **Presets** — Largo through Presto.
- **Keyboard** — Space (play/stop), T (tap), ↑↓ (±1), Shift+↑↓ (±10).
- **Persistence** — BPM / signature / accent saved to `localStorage`.

## Tests

```sh
npm test
```

Seven tests exercise `scheduler.js` against a fake `AudioContext` and a fake `setInterval`:

- first beat is scheduled within the lookahead window
- advancing `currentTime` queues subsequent beats at exactly `60 / bpm` seconds apart
- beat index wraps on `beatsPerBar`
- `setBpm` affects only future beats
- `setBeatsPerBar` clamps an out-of-range beat index
- `stop` clears the timer
- `start` resets the beat index

The scheduler is isolated from the DOM and the real audio clock, so these tests run deterministically under Node.

## Why `AudioContext.currentTime` and not `setTimeout`?

`setTimeout(fn, 500)` does **not** guarantee that `fn` runs exactly 500 ms later. The browser's event loop may be busy (layout, another task, GC) and the callback can arrive 10–50 ms late. A metronome that calls `click()` from a `setInterval` callback drifts audibly within a few bars.

`AudioContext.currentTime` is the clock used by the audio rendering thread. When you call `osc.start(t)`, the sample at offset `t` is emitted at the hardware clock's time `t`, no matter what the JS main thread is doing. Pre-scheduling even 100 ms into the future absorbs all the jitter the main thread can throw at it.

The scheduler code is ~60 lines including test hooks — see `scheduler.js`.

## License

MIT — see [LICENSE](LICENSE).

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/metronome/
- 📝 dev.to: https://dev.to/sendotltd/why-settimeout-is-a-bad-metronome-and-what-to-use-instead-1n83
<!-- /sen-publish:links -->
