// Tumbleworks sound — every effect is synthesised with WebAudio oscillators
// and noise buffers, so the game ships no audio files at all. The context is
// created on the first user gesture (browsers block audio before that).

export function createAudio() {
  let ctx = null;
  let enabled = true;

  function ensure() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); // resume can reject outside a gesture; the game plays on regardless
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo = null) {
    const ac = ensure();
    if (!ac || !enabled) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  }

  function noise(dur, vol, lowpass = 1200) {
    const ac = ensure();
    if (!ac || !enabled) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start();
  }

  return {
    unlock() { ensure(); },
    toggle() { enabled = !enabled; return enabled; },
    get enabled() { return enabled; },
    place() { tone(520, 0.07, 'triangle', 0.12, 760); },
    snap(strength = 1) { noise(0.16, 0.25 * strength, 900); tone(180, 0.1, 'square', 0.08, 60); },
    thud(strength = 1) { noise(0.09, 0.12 * Math.min(1, strength), 500); },
    pop() { tone(300, 0.12, 'sine', 0.2, 900); },
    boom() { noise(0.5, 0.5, 700); tone(90, 0.45, 'sine', 0.35, 35); },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => {
        setTimeout(() => tone(f, 0.22, 'triangle', 0.18), i * 110);
      });
    },
    click() { tone(800, 0.04, 'square', 0.06); },
  };
}
