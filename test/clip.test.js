// The teacher's recordings: silence is cut, loudness evened out, and the result is a valid WAV.
const test = require("node:test");
const assert = require("node:assert/strict");

test("a quiet recording with silence around it is trimmed and made louder", async () => {
  const { tidy, toWav } = await import("../public/clip.mjs");
  const rate = 22050, s = new Float32Array(rate * 3); // 1 s silence, 1 s voice, 1 s silence
  for (let i = rate; i < rate * 2; i++) s[i] = .2 * Math.sin(i / 10);
  const out = tidy(s, rate);
  assert.ok(out.length > rate && out.length < rate * 1.3, "about one second is left: " + out.length / rate);
  assert.ok(Math.abs(Math.max(...out) - .9) < .01);
  assert.equal(tidy(new Float32Array(rate), rate), null, "silence is refused");

  const b = Buffer.from(toWav(out, rate));
  assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 16), "RIFFWAVEfmt ");
  assert.equal(b.readUInt32LE(24), rate);
  assert.equal(b.length, 44 + out.length * 2);
  assert.ok(Math.abs(b.readInt16LE(44 + 2000 * 2) / 32767 - out[2000]) < .001);
});
