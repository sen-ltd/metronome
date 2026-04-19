import { createScheduler } from "./scheduler.js";

const els = {
  beats: document.getElementById("beats"),
  bpm: document.getElementById("bpm"),
  bpmSlider: document.getElementById("bpmSlider"),
  bpmUp: document.getElementById("bpmUp"),
  bpmDown: document.getElementById("bpmDown"),
  play: document.getElementById("playBtn"),
  tap: document.getElementById("tapBtn"),
  sig: document.getElementById("sig"),
  accent: document.getElementById("accent"),
  presets: document.querySelectorAll(".preset"),
};

const state = {
  bpm: 120,
  sig: "4/4",
  accent: true,
  playing: false,
};

let audioCtx = null;
let scheduler = null;
const STORAGE_KEY = "metronome:v1";

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function click(ctx, time, accent) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1500 : 1000;
  osc.type = "square";
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.35, time + 0.001);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.06);
}

function beatsPerBar(sig) {
  return Number(sig.split("/")[0]);
}

function renderBeats(current = -1) {
  const n = beatsPerBar(state.sig);
  if (els.beats.children.length !== n) {
    els.beats.replaceChildren(
      ...Array.from({ length: n }, (_, i) => {
        const el = document.createElement("div");
        el.className = "beat";
        el.role = "listitem";
        el.dataset.i = String(i);
        return el;
      })
    );
  }
  for (const el of els.beats.children) {
    const i = Number(el.dataset.i);
    el.classList.toggle("on", i === current);
    el.classList.toggle("accent", i === 0 && state.accent && i === current);
  }
}

function flashBeat(index) {
  renderBeats(index);
  const target = els.beats.children[index];
  if (!target) return;
  clearTimeout(target._timer);
  target._timer = setTimeout(() => {
    target.classList.remove("on", "accent");
  }, Math.min(120, 60000 / state.bpm / 3));
}

function setBpm(value, { skipInput = false } = {}) {
  const v = Math.max(30, Math.min(300, Math.round(value)));
  state.bpm = v;
  if (!skipInput) els.bpm.value = String(v);
  els.bpmSlider.value = String(v);
  if (scheduler) scheduler.setBpm(v);
  markPresetActive();
  save();
}

function setSig(sig) {
  state.sig = sig;
  els.sig.value = sig;
  if (scheduler) scheduler.setBeatsPerBar(beatsPerBar(sig));
  renderBeats(-1);
  markPresetActive();
  save();
}

function markPresetActive() {
  for (const btn of els.presets) {
    const isActive =
      Number(btn.dataset.bpm) === state.bpm && btn.dataset.sig === state.sig;
    btn.classList.toggle("active", isActive);
  }
}

function start() {
  const ctx = ensureAudio();
  scheduler = createScheduler({
    audioCtx: ctx,
    bpm: state.bpm,
    beatsPerBar: beatsPerBar(state.sig),
    onBeat: ({ beat, time }) => {
      const delay = Math.max(0, (time - ctx.currentTime) * 1000);
      setTimeout(() => flashBeat(beat), delay);
      click(ctx, time, beat === 0 && state.accent);
    },
  });
  scheduler.start();
  state.playing = true;
  els.play.textContent = "Stop";
  els.play.classList.add("playing");
}

function stop() {
  if (scheduler) {
    scheduler.stop();
    scheduler = null;
  }
  state.playing = false;
  els.play.textContent = "Start";
  els.play.classList.remove("playing");
  renderBeats(-1);
}

function toggle() {
  if (state.playing) stop();
  else start();
}

// Tap tempo — rolling average of last 4 intervals
const taps = [];
function tap() {
  const now = performance.now();
  taps.push(now);
  while (taps.length > 5) taps.shift();
  const cutoff = now - 2500;
  while (taps.length && taps[0] < cutoff) taps.shift();
  if (taps.length < 2) return;
  const intervals = [];
  for (let i = 1; i < taps.length; i++) intervals.push(taps[i] - taps[i - 1]);
  const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  setBpm(60000 / avg);
  els.tap.animate(
    [{ transform: "scale(1)" }, { transform: "scale(0.96)" }, { transform: "scale(1)" }],
    { duration: 140 }
  );
}

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ bpm: state.bpm, sig: state.sig, accent: state.accent })
    );
  } catch {}
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.bpm) setBpm(saved.bpm);
    if (saved.sig) setSig(saved.sig);
    if (typeof saved.accent === "boolean") {
      state.accent = saved.accent;
      els.accent.checked = saved.accent;
    }
  } catch {}
}

// Wiring
els.play.addEventListener("click", toggle);
els.tap.addEventListener("click", tap);
els.bpmUp.addEventListener("click", () => setBpm(state.bpm + 1));
els.bpmDown.addEventListener("click", () => setBpm(state.bpm - 1));
els.bpm.addEventListener("change", (e) => setBpm(Number(e.target.value)));
els.bpmSlider.addEventListener("input", (e) => setBpm(Number(e.target.value)));
els.sig.addEventListener("change", (e) => setSig(e.target.value));
els.accent.addEventListener("change", (e) => {
  state.accent = e.target.checked;
  save();
});
for (const btn of els.presets) {
  btn.addEventListener("click", () => {
    setBpm(Number(btn.dataset.bpm));
    setSig(btn.dataset.sig);
  });
}

document.addEventListener("keydown", (e) => {
  const tag = e.target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (e.code === "Space") { e.preventDefault(); toggle(); }
  else if (e.key === "t" || e.key === "T") tap();
  else if (e.key === "ArrowUp") { e.preventDefault(); setBpm(state.bpm + (e.shiftKey ? 10 : 1)); }
  else if (e.key === "ArrowDown") { e.preventDefault(); setBpm(state.bpm - (e.shiftKey ? 10 : 1)); }
});

load();
renderBeats(-1);
markPresetActive();
