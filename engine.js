/*
 * Project Khel: rules + question engine.
 *
 * PURE LOGIC ONLY. No DOM, no canvas, no audio, no network, no timers.
 * It runs in the browser (loaded by index.html as window.KhelEngine) and in
 * Node (unit tests, and later a Unity/Godot port can copy the rules from here).
 *
 * Everything that varies between levels lives in the LEVELS config below, so
 * more levels can be added as data without touching the engine.
 *
 * Flow the renderer follows:
 *   state = createState(savedProgress)
 *   item  = nextQuestion(state)               // play item.voice (or say item.heard), show item.choices
 *   ...the child taps a choice...
 *   res   = applyVerdict(state, "correct" | "incorrect")
 *   for (ev of res.events) animate(ev)        // see the event list on applyVerdict
 *   save  = toProgress(state)                 // POST /api/progress
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KhelEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------------------------------------------------------------- config

  /** The numbers from the spec, in one place so they are easy to tune. */
  const RULES = {
    GOAL: 10, // steps that complete a stage. A right answer is one step forward, a wrong one is one step back (so random tapping gets nowhere)
    MAX_WRONG_IN_A_ROW: 3, // in a chase stage, this many misses in a row and the teacher catches the child
    MISS_GAP_MIN: 3, // a missed item returns after this many other items...
    MISS_GAP_MAX: 5, // ...up to this many
  };

  /**
   * Spoken names for letters, for the phone's own voice (the last resort: see default clips in public/voices):
   * "ay" is used instead of "A" (which can be read as the word "a").
   */
  const LETTER_NAMES = {
    a: "ay", b: "bee", c: "see", d: "dee", e: "E", f: "eff", g: "jee",
    h: "aitch", i: "eye", j: "jay", k: "kay", l: "el", m: "em", n: "en",
    o: "oh", p: "pee", q: "cue", r: "ar", s: "ess", t: "tee", u: "you",
    v: "vee", w: "double you", x: "ex", y: "why", z: "zed",
  };

  // ------------------------------------------------------------ item lists

  const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const LOWER = "abcdefghijklmnopqrstuvwxyz".split("");

  /**
   * One picture per letter, things young children know: the example word for that letter's sound,
   * shown to the teacher who records it.
   * (x uses fox, which ends in x: there is no common picture that starts with it.)
   */
  const PICTURES = {
    a: ["🍎", "apple"], b: ["⚽", "ball"], c: ["🐱", "cat"], d: ["🐶", "dog"], e: ["🥚", "egg"], f: ["🐟", "fish"],
    g: ["🐐", "goat"], h: ["🐎", "horse"], i: ["🍦", "ice cream"], j: ["🧃", "juice"], k: ["🪁", "kite"], l: ["🦁", "lion"],
    m: ["🐒", "monkey"], n: ["👃", "nose"], o: ["🍊", "orange"], p: ["🐷", "pig"], q: ["👸", "queen"], r: ["🐇", "rabbit"],
    s: ["☀️", "sun"], t: ["🐅", "tiger"], u: ["☂️", "umbrella"], v: ["🚐", "van"], w: ["🐳", "whale"], x: ["🦊", "fox"],
    y: ["🪀", "yo-yo"], z: ["🦓", "zebra"],
  };

  /**
   * The sound each consonant makes: [letter, what the game says]. The example word and picture
   * come from PICTURES; the recording page shows them so the teacher knows which sound to say. Hard c and g are used (cat, goat).
   */
  const CONSONANTS = [
    ["b", "buh"], ["c", "kuh"], ["d", "duh"], ["f", "fuh"], ["g", "guh"], ["h", "huh"], ["j", "juh"],
    ["k", "kuh"], ["l", "luh"], ["m", "muh"], ["n", "nuh"], ["p", "puh"], ["q", "kwuh"], ["r", "ruh"],
    ["s", "suh"], ["t", "tuh"], ["v", "vuh"], ["w", "wuh"], ["x", "ksuh"], ["y", "yuh"], ["z", "zuh"],
  ].map(([l, say]) => [l, say, PICTURES[l][1], PICTURES[l][0]]);

  /**
   * Vowel sounds. A long vowel is shown with a macron (ā) and a short one with a breve (ă),
   * the way phonics books mark them. [shown, what the game says, example word, picture]
   */
  const VOWELS = [
    ["ā", "ay", "cake", "🎂"], ["ē", "ee", "tree", "🌳"], ["ī", "eye", "bike", "🚲"], ["ō", "oh", "boat", "⛵"], ["ū", "you", "cube", "🧊"], // long
    ["ă", "aa", "apple", "🍎"], ["ĕ", "eh", "egg", "🥚"], ["ĭ", "ih", "insect", "🐞"], ["ŏ", "ah", "octopus", "🐙"], ["ŭ", "uh", "umbrella", "☂️"], // short
  ];

  /** Consonant-vowel-consonant words with a short vowel, each with a picture. The child reads the word. */
  const CVC_WORDS = Object.entries({
    cat: "🐱", hat: "🎩", map: "🗺️", bag: "🎒", sad: "😢", can: "🥫", bat: "🦇", man: "👨",
    bed: "🛏️", pen: "🖊️", red: "🔴", net: "🥅", leg: "🦵", hen: "🐔", jet: "✈️", web: "🕸️",
    pig: "🐷", fin: "🦈", lip: "👄", bin: "🗑️", big: "🐘", kid: "🧒", six: "6️⃣", zip: "🤐",
    dog: "🐶", hot: "🔥", pot: "🍲", mop: "🧹", box: "📦", rod: "🎣", fox: "🦊", log: "🪵",
    sun: "☀️", cup: "☕", bus: "🚌", tub: "🛁", nut: "🥜", hut: "🛖", bug: "🐛", hug: "🤗",
  }).map(([word, clue]) => ({ display: word, heard: word, clue, voice: "word-" + word }));

  /**
   * Which letters (or words) sound alike. A listening question never offers two choices from the same
   * group, so a child is never asked to tell B from D or P, M from N, and so on.
   */
  const NAME_GROUPS = { // letter NAMES: bee cee dee ee gee pee tee vee zed all end in "ee"; eff ell em en ess ex all start with "e"
    b: "ee", c: "ee", d: "ee", e: "ee", g: "ee", p: "ee", t: "ee", v: "ee", z: "ee",
    f: "eh", l: "eh", m: "eh", n: "eh", s: "eh", x: "eh",
    a: "ay", j: "ay", k: "ay", i: "eye", y: "eye", q: "oo", u: "oo", w: "oo", r: "r", o: "o", h: "h",
  };
  const SOUND_GROUPS = { // consonant SOUNDS that are easy to mix up
    b: "p", p: "p", d: "t", t: "t", g: "k", k: "k", c: "k", q: "k", s: "s", z: "s",
    m: "m", n: "m", f: "f", v: "f", w: "f", l: "f", r: "f", y: "f", // v and w are the same sound in much Indian English
    h: "h", j: "j", x: "x",
  };
  const VOWEL_GROUPS = { "ā": "a1", "ē": "e1", "ī": "i1", "ō": "o1", "ū": "u1", "ă": "a2", "ĕ": "ei", "ĭ": "ei", "ŏ": "ou", "ŭ": "ou" };
  const WORD_GROUP = (it) => ({ a: "a", e: "ei", i: "ei", o: "ou", u: "ou" })[it.key[1]]; // words: by their short vowel
  const letterGroup = (table) => (it) => table[it.key.toLowerCase()];
  const mapGroup = (table) => (it) => table[it.key];

  // What a child SEES is the plain letter (a, e, i, o, u: no marks over them, which would only confuse). The long and
  // short a, e, i, o, u are told apart by their picture word (cake / apple). The key keeps the old mark, so saved progress still matches.
  const plain = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const soundItem = ([shown, say, example, clue]) => {
    const nfd = shown.normalize("NFD"), kind = /\u0304/.test(nfd) ? "long" : /\u0306/.test(nfd) ? "short" : "";
    const letter = plain(shown);
    return {
      key: shown, display: letter,
      heard: say, slow: true, // the phone's voice says it as ONE long sound
      hint: (kind ? kind + " " : "") + letter + ", as in " + example, // shown to the teacher who records it
      clue, voice: "sound-" + (kind ? kind + "-" : "") + letter,
    };
  };

  /*
   * Level config. Items may be plain strings (a letter) or objects (see soundItem).
   * `kid` is the short friendly label the game shows to children.
   * The first difficulty of a level is the road from Asawarpur to Ashoka; `chase: true` marks the
   * campus, where the teacher runs after the child and can catch them.
   * To add a level, add an entry here: the engine and the screens need no other change.
   */
  // What each stage's question says on screen, and which choices sound alike.
  const LISTEN_NAME = { prompt: "Which letter is this?", group: letterGroup(NAME_GROUPS) };
  const LISTEN_SOUND = { prompt: "Which letter says this sound?", group: letterGroup(SOUND_GROUPS) };
  const LISTEN_VOWEL = { prompt: "Which vowel says this sound?", group: mapGroup(VOWEL_GROUPS) };
  const LISTEN_WORD = { prompt: "Tap the word you hear!", group: WORD_GROUP };

  const LEVELS = [
    {
      id: 1,
      name: "Level 1",
      difficulties: [
        { id: 1, name: "Letter names: upper case", kid: "Big letters", listen: LISTEN_NAME, items: UPPER },
        { id: 2, chase: true, name: "Letter names: lower case", kid: "Small letters", listen: LISTEN_NAME, items: LOWER },
      ],
    },
    {
      id: 2,
      name: "Level 2",
      difficulties: [
        { id: 1, name: "Letter names: lower case", kid: "Small letters", listen: LISTEN_NAME, items: LOWER },
        { id: 2, chase: true, name: "Consonant sounds", kid: "Letter sounds", listen: LISTEN_SOUND, items: CONSONANTS.map(soundItem) },
      ],
    },
    {
      id: 3,
      name: "Level 3",
      difficulties: [
        { id: 1, name: "Consonant sounds", kid: "Letter sounds", listen: LISTEN_SOUND, items: CONSONANTS.map(soundItem) },
        { id: 2, chase: true, name: "Vowel sounds (long and short)", kid: "Vowel sounds", listen: LISTEN_VOWEL, items: VOWELS.map(soundItem) },
      ],
    },
    {
      id: 4,
      name: "Level 4",
      difficulties: [
        { id: 1, name: "Vowel sounds (long and short)", kid: "Vowel sounds", listen: LISTEN_VOWEL, items: VOWELS.map(soundItem) },
        { id: 2, chase: true, name: "Short vowels in CVC words", kid: "Read the word", listen: LISTEN_WORD, items: CVC_WORDS },
      ],
    },
  ];

  /** Turn a config item (string or object) into { key, display, heard, slow, hint, clue, voice }. */
  function normalizeItem(raw) {
    if (typeof raw !== "string") return Object.assign({ key: raw.display, slow: false, hint: "" }, raw);
    const l = raw.toLowerCase();
    // A and a share one recording: they have the same name.
    return { key: raw, display: raw, heard: LETTER_NAMES[l] || raw, slow: false, hint: "the letter's name", clue: "", voice: "name-" + l };
  }

  /** Everything a teacher can record, in groups: [{ name, clips: [{ voice, display, hint, clue }] }]. */
  const VOICES = [
    { name: "Letter names", items: LOWER },
    { name: "Letter sounds", items: CONSONANTS.map(soundItem) },
    { name: "Vowel sounds", items: VOWELS.map(soundItem) },
    { name: "Words", items: CVC_WORDS },
  ].map((g) => ({ name: g.name, clips: g.items.map(normalizeItem) }));

  // ----------------------------------------------------------------- state

  const covKey = (levelId, diffId) => levelId + ":" + diffId;

  function findLevelIndex(levels, levelId) {
    const i = levels.findIndex((l) => l.id === levelId);
    return i >= 0 ? i : 0;
  }

  /**
   * Build a fresh game state from saved progress (or nothing, for a new child).
   * progress = { level, difficulty, covered: { "1:1": ["A", ...] }, completedLevels: [1] }
   * Streak and wrong-in-a-row always start fresh on a new session.
   */
  function createState(progress, levels) {
    levels = levels || LEVELS;
    progress = progress || {};
    const levelIndex = findLevelIndex(levels, progress.level);
    const level = levels[levelIndex];
    let diffIndex = level.difficulties.findIndex((d) => d.id === progress.difficulty);
    if (diffIndex < 0) diffIndex = 0;
    const covered = {};
    for (const [k, v] of Object.entries(progress.covered || {})) covered[k] = Array.from(v);
    return {
      levels,
      levelIndex,
      diffIndex,
      steps: 0, // how far along this stage: GOAL finishes it
      streak: 0, // right answers in a row (the runner speeds up)
      wrongInARow: 0, // in a chase, also how close the teacher is: 3 = caught
      covered, // { "levelId:diffId": [item keys answered correctly at least once] }
      completedLevels: Array.from(progress.completedLevels || []),
      missed: [], // [{ key, wait }]: missed items waiting to come back
      lastKey: null, // key of the item asked most recently
      current: null, // the item being asked right now
      status: "playing", // "playing" | "levelComplete"
    };
  }

  const currentLevel = (s) => s.levels[s.levelIndex];
  const currentDifficulty = (s) => currentLevel(s).difficulties[s.diffIndex];

  /** All items of the current difficulty, normalised. */
  function poolOf(s) {
    return currentDifficulty(s).items.map(normalizeItem);
  }

  function coveredKeys(s) {
    const k = covKey(currentLevel(s).id, currentDifficulty(s).id);
    return (s.covered[k] = s.covered[k] || []);
  }

  function markCovered(s, key) {
    const list = coveredKeys(s);
    if (!list.includes(key)) list.push(key);
  }

  /**
   * Reset the per-attempt counters (used on moving on and on repeating a stage).
   * lastKey is kept on purpose: after "Let's try again" the item just missed
   * must not be asked straight away either.
   */
  function resetAttempt(s) {
    s.steps = 0;
    s.streak = 0;
    s.wrongInARow = 0;
    s.missed = [];
    s.current = null;
  }

  // ------------------------------------------------------ question engine

  function pick(arr, rng) {
    return arr[Math.floor(rng() * arr.length)];
  }

  const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /**
   * Three choices for a question: the right one and two that sound clearly different from it
   * AND from each other (each from a different sound group). Returns null if the pool is too small.
   */
  function listenChoices(s, item, rng) {
    const cfg = currentDifficulty(s).listen;
    if (!cfg) return null;
    const group = cfg.group, mine = group(item), byGroup = new Map();
    for (const it of poolOf(s)) {
      const g = group(it);
      if (it.key === item.key || g === mine || it.display === item.display) continue; // never two tiles that look the same
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(it);
    }
    const chosen = [item];
    for (const g of shuffle(Array.from(byGroup.keys()), rng)) {
      const options = byGroup.get(g).filter((it) => !chosen.some((c) => c.display === it.display));
      if (options.length) chosen.push(pick(options, rng));
      if (chosen.length === 3) break;
    }
    return chosen.length === 3 ? shuffle(chosen, rng) : null;
  }

  /**
   * Choose the next item to ask and store it as state.current, with three `choices` to tap.
   *  1. A missed item whose countdown has reached 0 comes back first.
   *  2. Otherwise an uncovered item, in random order.
   *  3. If everything is covered, any item from the whole pool.
   * Never the same item twice in a row. Items waiting in the missed queue are
   * not drawn from the pool, so the 3 to 5 item gap is respected.
   */
  function nextQuestion(s, rng) {
    rng = rng || Math.random;
    const pool = poolOf(s);
    const byKey = new Map(pool.map((it) => [it.key, it]));

    let chosen = null;

    // 1. a missed item that is due
    const due = s.missed.findIndex((m) => m.wait <= 0 && m.key !== s.lastKey);
    if (due >= 0) {
      chosen = byKey.get(s.missed[due].key);
      s.missed.splice(due, 1);
    }

    // 2 and 3. draw from the pool
    if (!chosen) {
      const waiting = new Set(s.missed.map((m) => m.key));
      const done = new Set(coveredKeys(s));
      const notRecent = (it) => it.key !== s.lastKey;
      const notWaiting = (it) => !waiting.has(it.key);

      const tiers = [
        pool.filter((it) => notRecent(it) && notWaiting(it) && !done.has(it.key)), // uncovered
        pool.filter((it) => notRecent(it) && notWaiting(it)), // whole pool
        pool.filter(notRecent), // tiny pools only: ignore the missed queue
        pool, // pool of one: nothing else to choose
      ];
      const candidates = tiers.find((t) => t.length > 0);
      chosen = pick(candidates, rng);
      // A drawn item that was also queued (tiny pools only) leaves the queue.
      s.missed = s.missed.filter((m) => m.key !== chosen.key);
    }

    // Every other waiting item is now one question closer to returning.
    for (const m of s.missed) if (m.wait > 0) m.wait -= 1;

    chosen.choices = listenChoices(s, chosen, rng);
    chosen.prompt = (currentDifficulty(s).listen || {}).prompt || "";

    s.current = chosen;
    s.lastKey = chosen.key;
    return chosen;
  }

  // ----------------------------------------------------------------- rules

  /**
   * Apply the child's answer to state.current. Mutates state and returns
   * { events } for the renderer, in the order they should be played:
   *
   *   { type: "correct",   item, streak }
   *   { type: "incorrect", item, wrongInARow }              // in a chase the teacher gets closer
   *   { type: "difficultyComplete", fromDifficulty, toDifficulty }
   *   { type: "levelComplete", level, nextLevel }           // nextLevel is null after the last level
   *   { type: "repeatStage", reason: "caught", fromDifficulty, toDifficulty }  // 3 wrong in a row in a chase stage
   *
   * After "difficultyComplete" and "repeatStage" the counters are already reset
   * and the next call to nextQuestion() belongs to the new stage.
   */
  function applyVerdict(s, verdict, rng) {
    rng = rng || Math.random;
    if (s.status !== "playing") throw new Error("Game is not in play");
    if (!s.current) throw new Error("No question is being asked");
    if (verdict !== "correct" && verdict !== "incorrect") throw new Error("Bad verdict: " + verdict);

    const item = s.current;
    const events = [];
    const level = currentLevel(s);
    const fromDifficulty = currentDifficulty(s).id;

    if (verdict === "correct") {
      s.streak += 1;
      s.steps += 1;
      s.wrongInARow = 0;
      markCovered(s, item.key);
      events.push({ type: "correct", item, streak: s.streak });

      if (s.steps >= RULES.GOAL) {
        if (s.diffIndex + 1 < level.difficulties.length) {
          s.diffIndex += 1;
          resetAttempt(s);
          events.push({
            type: "difficultyComplete",
            fromDifficulty,
            toDifficulty: currentDifficulty(s).id,
          });
        } else {
          // Last difficulty done: the level is complete. The saved position moves to
          // Difficulty 1 of the next level (after the last level it stays on that level).
          if (!s.completedLevels.includes(level.id)) s.completedLevels.push(level.id);
          s.status = "levelComplete";
          const next = s.levels[s.levelIndex + 1] || null;
          if (next) s.levelIndex += 1;
          s.diffIndex = 0;
          resetAttempt(s);
          events.push({ type: "levelComplete", level: level.id, nextLevel: next ? next.id : null });
        }
      }
    } else {
      s.streak = 0;
      s.steps = Math.max(0, s.steps - 1);
      s.wrongInARow += 1;
      // The missed item returns after 3 to 5 other items.
      const gap =
        RULES.MISS_GAP_MIN + Math.floor(rng() * (RULES.MISS_GAP_MAX - RULES.MISS_GAP_MIN + 1));
      s.missed = s.missed.filter((m) => m.key !== item.key);
      s.missed.push({ key: item.key, wait: gap });
      events.push({ type: "incorrect", item, wrongInARow: s.wrongInARow });

      if (currentDifficulty(s).chase && s.wrongInARow >= RULES.MAX_WRONG_IN_A_ROW) {
        // Caught: back to the start of the road.
        s.diffIndex = 0;
        resetAttempt(s);
        events.push({
          type: "repeatStage",
          reason: "caught",
          fromDifficulty,
          toDifficulty: currentDifficulty(s).id,
        });
      }
    }

    s.current = null;
    return { events };
  }

  // -------------------------------------------------------------- progress

  /** What is saved on the server after each verdict and on moving on. */
  function toProgress(s) {
    return {
      level: currentLevel(s).id,
      difficulty: currentDifficulty(s).id,
      covered: JSON.parse(JSON.stringify(s.covered)),
      completedLevels: Array.from(s.completedLevels),
    };
  }

  return {
    RULES,
    LEVELS,
    VOICES,
    createState,
    nextQuestion,
    applyVerdict,
    listenChoices,
    toProgress,
    normalizeItem,
    currentLevel,
    currentDifficulty,
    poolOf,
  };
});
