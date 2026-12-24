/*
 * Makes public/voices/<id>.mp3: what children hear until a teacher records their own voice.
 * Run again after adding letters, sounds or words to engine.js. Windows only (it uses the Indian
 * English voice "Heera" that comes with Windows), and needs ffmpeg:  node tools/default-voices.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { tidy, toWav } from "../public/clip.mjs";
const { VOICES } = createRequire(import.meta.url)("../public/engine.js");

// Sounds are given as phonetics: spelled out ("ih", "ksuh") the voice may read the letters instead.
const SOUNDS = {
  b: "bə", c: "kə", d: "də", f: "fə", g: "ɡə", h: "hə", j: "dʒə", k: "kə", l: "lə", m: "mə", n: "nə", p: "pə", q: "kwə", r: "rə",
  s: "sə", t: "tə", v: "və", w: "wə", x: "ks", y: "jə", z: "zə",
  "long-a": "eɪ", "long-e": "iː", "long-i": "aɪ", "long-o": "oʊ", "long-u": "juː", "short-a": "æ", "short-e": "ɛ", "short-i": "ɪ", "short-o": "ɒ", "short-u": "ʌ",
};
const speech = ({ voice, display }) => {
  const [kind, ...rest] = voice.split("-"), id = rest.join("-");
  if (kind === "name") return `<say-as interpret-as="characters">${display.toUpperCase()}</say-as>`;
  if (kind === "sound") return `<prosody rate="-30%"><phoneme alphabet="ipa" ph="${SOUNDS[id]}">${display}</phoneme></prosody>`;
  return display;
};

const dir = mkdtempSync(join(tmpdir(), "khel-")), out = new URL("../public/voices/", import.meta.url);
mkdirSync(out, { recursive: true });
const clips = VOICES.flatMap((g) => g.clips);
writeFileSync(join(dir, "list.json"), JSON.stringify(clips.map((c) => ({
  id: c.voice, ssml: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-IN">${speech(c)}</speak>`,
}))));
writeFileSync(join(dir, "speak.ps1"), `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' } | Select-Object -First 1
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$s.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like '*Heera*' } | Select-Object -First 1
foreach ($c in (Get-Content -Raw -Encoding UTF8 "$PSScriptRoot\\list.json" | ConvertFrom-Json)) {
  $task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($s.SynthesizeSsmlToStreamAsync($c.ssml)))
  $in = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result)
  $f = [System.IO.File]::Create("$PSScriptRoot\\$($c.id).wav"); $in.CopyTo($f); $f.Close()
}`);
execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dir, "speak.ps1")], { stdio: "inherit" });

const RATE = 22050;
for (const { voice } of clips) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", join(dir, voice + ".wav"), "-ac", "1", "-ar", RATE, "-f", "f32le", "-"]);
  const samples = tidy(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), RATE);
  if (!samples) throw new Error("silent: " + voice);
  writeFileSync(join(dir, "tidy.wav"), Buffer.from(toWav(samples, RATE)));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, "tidy.wav"), "-b:a", "64k", join(dir, "out.mp3")]);
  writeFileSync(new URL(voice + ".mp3", out), readFileSync(join(dir, "out.mp3")));
  console.log(voice, (samples.length / RATE).toFixed(2) + "s");
}
rmSync(dir, { recursive: true });
