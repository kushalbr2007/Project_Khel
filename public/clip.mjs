/*
 * Project Khel: tidy a teacher's recording. Pure functions, no DOM.
 * WAV is used because every phone can play it (Android records webm, iPhones record mp4).
 */

/** Cut the silence off both ends and even out the loudness. Returns null if nothing was said. */
export function tidy(samples, rate) {
  const win = Math.round(rate / 100), loud = [];
  for (let i = 0; i < samples.length; i += win) {
    let peak = 0;
    for (let j = i; j < Math.min(i + win, samples.length); j++) peak = Math.max(peak, Math.abs(samples[j]));
    loud.push(peak);
  }
  const max = loud.reduce((a, b) => Math.max(a, b), 0);
  if (max < .015) return null;
  const heard = (v) => v > max * .08;
  const from = Math.max(0, loud.findIndex(heard) - 12) * win;            // 120 ms before the voice, so a soft h or f is kept
  const to = Math.min(samples.length, (loud.findLastIndex(heard) + 16) * win); // 150 ms after it
  return samples.slice(from, to).map((v) => v * .9 / max);
}

/** Mono 16-bit WAV file. */
export function toWav(samples, rate) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return v.buffer;
}
