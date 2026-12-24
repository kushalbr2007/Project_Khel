# Project Khel (prototype)

A fast, blocky, Crossy-Road-style runner that teaches the English alphabet and early phonics. A child
hops along the road from **Asawarpur** to **Ashoka**. The child waits at the kerb, the game says a letter,
three letters pop up, and the right one sends them leaping across the road to the next kerb, where the
next question is already waiting. At Ashoka a **teacher starts chasing them**.

The teacher can record their own voice for everything the child hears.

## How it plays

- **Every level has two stages:** the road from Asawarpur to the Ashoka gate, then the campus with the
  teacher behind you.
- **Right answer:** a spinning leap over to the next kerb, a coin, more speed, one step along the journey bar.
  This is the only way forward.
- **Wrong answer:** the runner steps out, something just misses them, and they stumble back to the kerb. One step back on the bar, and the right letter stays lit for about two and a half seconds. The missed
  letter comes back after 3 to 5 others. **10 steps** finish a stage. Tapping at random goes nowhere.
- **Traffic:** from Asawarpur, cows, buffaloes, goats, dogs, cycles, bullock carts and handcarts share the road
  with motor vehicles. Inside Ashoka there are only cars.
- **Time:** while the child thinks, the screen creeps forward and the runner slides down it. Waiting 9 seconds
  counts as a miss.
- **On campus** the teacher creeps closer too.
  **3 misses in a row and she catches them** ("Caught you! Let's try again!"), back to Asawarpur. A
  right answer leaves her behind again. On the road nobody can catch you.
- The three choices never sound alike (no B with D, no M with N) and never look the same.

| Level | Road to Ashoka | Ashoka, with the teacher chasing |
|---|---|---|
| 1 | Letter names, upper case | Letter names, lower case |
| 2 | Letter names, lower case | Consonant sounds |
| 3 | Consonant sounds | Vowel sounds, long and short |
| 4 | Vowel sounds, long and short | Short-vowel words (cat, pig, sun...) |

## Recording the voice

Menu, **Admin**, teacher password. For each letter, sound or word: **Record**, say it, **Stop** (it plays
back), **Save**. From then on every child hears that recording. Silence at both ends is cut off
automatically. Anything not recorded uses the default clip in `public/voices/`.

The microphone only works on an `https://` address or on the computer running the server
(`http://localhost:3000`). Browsers block it on `http://192.168...` addresses.

Recordings are stored in the database file, so they last as long as that file does. Render's free
plan wipes it on every restart.

## Run it

You need Node 20 or newer.

```bash
npm install
npm start
```

The server prints an address for this computer and one for phones on the same Wi-Fi.

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `ADMIN_PASSWORD` | `teacher` | The one shared teacher password. **Change it** for real use |
| `DB_PATH` | `./khel.db` | The SQLite file: accounts, progress and voice recordings |

**npm 12 note:** if `npm install` warns that a script was blocked, run
`npm install-scripts approve better-sqlite3` and then `npm rebuild better-sqlite3`.

## Files

| File | What it is |
|---|---|
| `server.js` | Express + SQLite server and the JSON API |
| `public/index.html` | Screens, game flow, sound, the Voices page (CSS and JS inline) |
| `public/engine.js` | Pure rules, question engine, the `LEVELS`, and the list of things to record (`VOICES`) |
| `public/world.js` | **All the artwork**: the 3D world, people, vehicles, buildings (three.js) |
| `public/glyphs.js` | Letters as strokes, turned into pixels |
| `public/clip.mjs` | Trims a recording and makes it a WAV |
| `public/voices/` | Default clips (an Indian English computer voice), one per letter, sound and word |
| `tools/default-voices.mjs` | Makes those clips again (Windows and ffmpeg). Run it after adding letters or words |
| `test/` | `npm test` |

three.js is served from `node_modules` at `/vendor`, so phones need no internet beyond this server.

Tuning: speeds, the 9 seconds and the teacher's distances are at the top of the script in
`public/index.html`; the 10 steps and 3 misses are `RULES` in `public/engine.js`.

## Good to know

- Children log in with a unique name and a 4 number PIN (hashed; 5 wrong tries lock the name for 60 seconds).
- Level, stage, coins and letters covered are saved after every answer. Leaving mid-stage restarts that stage.
- The music button turns off music and effects but not the voice, because the voice is the question.
- Letter Z is "zed".
- On a laptop the game shows as a phone-shaped column.
