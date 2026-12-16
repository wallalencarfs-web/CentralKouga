// Sintetizador leve via Web Audio API para efeitos dos Resgates e Alertas
// (serve como som padrão imediato e fallback caso você não envie MP3 próprio).

let _ctx = null;
function ctx() {
  if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (_ctx.state === "suspended") _ctx.resume();
  return _ctx;
}

export function playTaiko(vol = 0.8) {
  const c = ctx();
  [0, 0.22].forEach((delay, idx) => {
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(idx === 0 ? 130 : 155, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.35);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.45);
  });
}

export function playGongo(vol = 0.7) {
  const c = ctx();
  const t = c.currentTime;
  [110, 165, 224, 338].forEach((freq, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = i % 2 === 0 ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.96, t + 2.4);
    gain.gain.setValueAtTime(vol / (i + 1.5), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 2.6);
  });
}

export function playSininho(vol = 0.5) {
  const c = ctx();
  [880, 1318.5, 1760].forEach((freq, i) => {
    const t = c.currentTime + i * 0.11;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(vol * 0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.95);
  });
}

export function playAlertaChime(tipo = "seguidor", vol = 0.6) {
  const c = ctx();
  const notas =
    tipo === "membro" ? [523.25, 659.25, 783.99, 1046.5] :
    tipo === "apoio"  ? [440, 554.37, 659.25, 880] :
                        [587.33, 880];
  notas.forEach((f, i) => {
    const t = c.currentTime + i * 0.1;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(f, t);
    gain.gain.setValueAtTime(vol * 0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.65);
  });
}
