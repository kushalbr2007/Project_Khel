// Unit tests for the rules + question engine. Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../public/engine.js");

/** Small deterministic random number generator (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const types = (res) => res.events.map((e) => e.type);

/** Ask a question and give a verdict. */
function ask(s, verdict, rng) {
  const item = E.nextQuestion(s, rng);
  const res = E.applyVerdict(s, verdict, rng);
  return { item, res };
}

const GOAL = E.RULES.GOAL;

test("GOAL right answers finish Difficulty 1 (the road) and move to Difficulty 2 (Ashoka)", () => {
  const s = E.createState();
  const rng = seeded(1);
  let last;
  for (let i = 0; i < GOAL; i++) last = ask(s, "correct", rng).res;
  assert.deepEqual(types(last), ["correct", "difficultyComplete"]);
  assert.equal(E.currentDifficulty(s).id, 2);
  assert.equal(s.status, "playing");
});

test("a wrong answer is one step back (never below 0) and empties the streak", () => {
  const s = E.createState();
  const rng = seeded(2);
  ask(s, "incorrect", rng);
  assert.equal(s.steps, 0);
  for (let i = 0; i < 4; i++) ask(s, "correct", rng);
  assert.equal(s.streak, 4);
  const { res } = ask(s, "incorrect", rng);
  assert.deepEqual(types(res), ["incorrect"]);
  assert.equal(s.steps, 3);
  assert.equal(s.streak, 0);
  assert.equal(s.wrongInARow, 1);
});

test("tapping at random gets nowhere: it almost never finishes the road", () => {
  const rng = seeded(3);
  let finished = 0;
  for (let run = 0; run < 100; run++) {
    const s = E.createState();
    for (let i = 0; i < 100 && s.diffIndex === 0; i++) ask(s, rng() < 1 / 3 ? "correct" : "incorrect", rng);
    if (s.diffIndex > 0) finished++;
  }
  assert.ok(finished < 10, finished + " of 100 random runs finished");
});

test("only the chase stage has a teacher: on the road, wrong answers never send the child back", () => {
  for (const l of E.LEVELS) assert.deepEqual(l.difficulties.map((d) => !!d.chase), [false, true]);
  const s = E.createState();
  const rng = seeded(4);
  for (let i = 0; i < 20; i++) assert.deepEqual(types(ask(s, "incorrect", rng).res), ["incorrect"]);
});

test("no lives: any number of mistakes never repeats the stage unless 3 come in a row", () => {
  const s = E.createState({ level: 1, difficulty: 2 });
  const rng = seeded(5);
  for (let i = 0; i < 30; i++) {
    for (const v of ["incorrect", "incorrect", "correct"]) {
      const { res } = ask(s, v, rng);
      assert.ok(!types(res).includes("repeatStage"), "round " + i);
      s.steps = 0; // keep the stage going
    }
    assert.equal(s.wrongInARow, 0, "a correct answer lets the child get away");
  }
  assert.equal(E.currentDifficulty(s).id, 2);
});

test("counters reset when moving on to Difficulty 2", () => {
  const s = E.createState();
  const rng = seeded(6);
  ask(s, "incorrect", rng);
  for (let i = 0; i < GOAL; i++) ask(s, "correct", rng);
  assert.equal(E.currentDifficulty(s).id, 2);
  assert.equal(s.steps, 0);
  assert.equal(s.streak, 0);
  assert.equal(s.wrongInARow, 0);
  assert.deepEqual(s.missed, []);
});

test("counters reset when caught", () => {
  const s = E.createState({ level: 1, difficulty: 2 });
  const rng = seeded(7);
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  assert.equal(s.streak, 0);
  assert.equal(s.wrongInARow, 0);
  assert.deepEqual(s.missed, []);
});

test("failing Difficulty 2 goes back to the start of Difficulty 1", () => {
  const s = E.createState({ level: 1, difficulty: 2 });
  assert.equal(E.currentDifficulty(s).id, 2);
  const rng = seeded(8);
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  assert.equal(E.currentDifficulty(s).id, 1);
  assert.equal(s.status, "playing");
  // and to finish the level they must complete D1 and then D2 again
  for (let i = 0; i < GOAL; i++) ask(s, "correct", rng);
  assert.equal(E.currentDifficulty(s).id, 2);
  let res;
  for (let i = 0; i < GOAL; i++) res = ask(s, "correct", rng).res;
  assert.deepEqual(types(res), ["correct", "levelComplete"]);
  assert.equal(s.status, "levelComplete");
});

test("completing Difficulty 2 completes the level, remembers it, and the next Play starts the next level", () => {
  const s = E.createState({ level: 1, difficulty: 2 });
  const rng = seeded(9);
  let res;
  for (let i = 0; i < GOAL; i++) res = ask(s, "correct", rng).res;
  assert.equal(s.status, "levelComplete");
  assert.deepEqual(res.events[1], { type: "levelComplete", level: 1, nextLevel: 2 });
  const p = E.toProgress(s);
  assert.deepEqual(p.completedLevels, [1]);
  assert.equal(p.level, 2, "saved position moves to the next level");
  assert.equal(p.difficulty, 1, "...at Difficulty 1");
  assert.throws(() => E.nextQuestion(s, rng) && E.applyVerdict(s, "correct", rng));
});

test("after the last level, the saved position stays on that level", () => {
  const s = E.createState({ level: 4, difficulty: 2 });
  const rng = seeded(18);
  let res;
  for (let i = 0; i < GOAL; i++) res = ask(s, "correct", rng).res;
  assert.deepEqual(res.events[1], { type: "levelComplete", level: 4, nextLevel: null });
  const p = E.toProgress(s);
  assert.equal(p.level, 4);
  assert.equal(p.difficulty, 1);
  assert.deepEqual(p.completedLevels, [4]);
});

test("there are four levels, each with two difficulties, with the pools from the brief", () => {
  assert.deepEqual(E.LEVELS.map((l) => l.id), [1, 2, 3, 4]);
  for (const l of E.LEVELS) assert.equal(l.difficulties.length, 2);
  const pool = (level, diff) => E.poolOf(E.createState({ level, difficulty: diff }));
  // Level 2: D1 lower case letter names, D2 consonant sounds
  assert.equal(pool(2, 1).map((i) => i.display).join(""), "abcdefghijklmnopqrstuvwxyz");
  assert.equal(pool(2, 2).map((i) => i.display).join(""), "bcdfghjklmnpqrstvwxyz");
  // Level 3: D1 consonant sounds, D2 vowel sounds (long and short)
  assert.equal(pool(3, 1).length, 21);
  assert.equal(pool(3, 2).length, 10);
  // Level 4: D1 vowel sounds, D2 short vowels in CVC words
  assert.deepEqual(pool(4, 1).map((i) => i.key), pool(3, 2).map((i) => i.key));
  assert.ok(pool(4, 2).length >= 30);
});

test("vowel sounds: plain letters on screen (no marks), long and short told apart by key, hint and picture word", () => {
  const v = E.poolOf(E.createState({ level: 3, difficulty: 2 }));
  assert.deepEqual(v.map((i) => i.display), ["a", "e", "i", "o", "u", "a", "e", "i", "o", "u"]);
  assert.ok(v.every((i) => /^[a-z]$/.test(i.display)), "nothing but plain letters is ever shown");
  assert.equal(new Set(v.map((i) => i.key)).size, 10, "keys are unique (the old marked keys are kept, so saved progress still matches)");
  assert.equal(v[0].key, "ā");
  assert.equal(v[0].heard, "ay", "one sound, not repeated");
  assert.equal(v[0].hint, "long a, as in cake");
  assert.equal(v[5].hint, "short a, as in apple");
  assert.ok(v[0].slow, "sounds are spoken slowly so they stretch");
});

test("consonant sounds speak the sound, not the letter name", () => {
  const c = E.poolOf(E.createState({ level: 2, difficulty: 2 }));
  assert.equal(c.length, 21);
  assert.equal(c[0].display, "b");
  assert.equal(c[0].heard, "buh");
  assert.ok(!c.some((i) => "aeiou".includes(i.display)), "no vowels in the consonant list");
  assert.ok(c.every((i) => i.hint && i.heard));
});

test("CVC words: three letters, consonant-vowel-consonant, each short vowel used, no repeats", () => {
  const w = E.poolOf(E.createState({ level: 4, difficulty: 2 })).map((i) => i.display);
  assert.equal(new Set(w).size, w.length);
  for (const word of w) {
    assert.match(word, /^[^aeiou][aeiou][^aeiou]$/, word);
  }
  for (const v of "aeiou") assert.ok(w.filter((x) => x[1] === v).length >= 6, "enough words with " + v);
  assert.ok(E.poolOf(E.createState({ level: 4, difficulty: 2 })).every((i) => i.heard === i.display), "a word is spoken as itself");
});

test("failing Difficulty 2 of a later level goes back to Difficulty 1 of that same level", () => {
  const s = E.createState({ level: 3, difficulty: 2 });
  const rng = seeded(19);
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  assert.equal(E.currentLevel(s).id, 3);
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("covered letters are tracked per level and difficulty", () => {
  const s = E.createState({ level: 2, difficulty: 1 });
  const rng = seeded(20);
  const { item } = ask(s, "correct", rng);
  assert.deepEqual(s.covered["2:1"], [item.key]);
  assert.equal(s.covered["1:2"], undefined);
});

test("items not covered yet come first", () => {
  // The child has covered A to T (20 letters). The uncovered ones are U V W X Y Z.
  const covered = "ABCDEFGHIJKLMNOPQRST".split("");
  const s = E.createState({ level: 1, difficulty: 1, covered: { "1:1": covered } });
  const rng = seeded(10);
  const uncovered = new Set("UVWXYZ".split(""));
  // The next six questions must be exactly the uncovered letters.
  // (Answer wrong would re-queue, so answer correct but reset the steps so we do not move on.)
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const item = E.nextQuestion(s, rng);
    seen.push(item.key);
    E.applyVerdict(s, "correct", rng);
    s.steps = 0;
  }
  assert.equal(new Set(seen).size, 6, "no letter repeated");
  for (const k of seen) assert.ok(uncovered.has(k), k + " should have been uncovered");
});

test("when every item is covered, questions come from the whole pool", () => {
  const all = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const s = E.createState({ level: 1, difficulty: 1, covered: { "1:1": all } });
  const rng = seeded(11);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    seen.add(E.nextQuestion(s, rng).key);
    E.applyVerdict(s, "correct", rng);
    s.steps = 0;
  }
  assert.ok(seen.size > 20, "draws widely from the pool, saw " + seen.size);
});

test("a correct answer marks the item covered (once)", () => {
  const s = E.createState();
  const rng = seeded(12);
  const { item } = ask(s, "correct", rng);
  assert.deepEqual(s.covered["1:1"], [item.key]);
  const p = E.toProgress(s);
  assert.deepEqual(p.covered["1:1"], [item.key]);
  // A crossed item is not covered
  const second = ask(s, "incorrect", rng);
  assert.ok(!s.covered["1:1"].includes(second.item.key));
});

test("a missed item comes back after 3 to 5 other items (many random runs)", () => {
  const gaps = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const s = E.createState();
    const rng = seeded(seed * 7919);
    const missed = ask(s, "incorrect", rng).item.key;
    let others = 0;
    let returned = false;
    for (let i = 0; i < 12 && !returned; i++) {
      const { item } = ask(s, "correct", rng);
      s.steps = 0; // keep the stage going so only the spacing rule is tested
      if (item.key === missed) returned = true;
      else others++;
    }
    assert.ok(returned, "missed item must come back (seed " + seed + ")");
    assert.ok(others >= 3 && others <= 5, "gap was " + others + " (seed " + seed + ")");
    gaps.add(others);
  }
  assert.deepEqual([...gaps].sort(), [3, 4, 5], "all gap sizes 3, 4 and 5 occur");
});

test("example from the spec: missing the last letter asks 3 to 5 others, then it again", () => {
  // 25 letters covered, only Z left. The child misses Z.
  const covered = "ABCDEFGHIJKLMNOPQRSTUVWXY".split("");
  const s = E.createState({ level: 1, difficulty: 1, covered: { "1:1": covered } });
  const rng = seeded(13);
  const first = ask(s, "incorrect", rng).item;
  assert.equal(first.key, "Z", "Z is the only uncovered letter, so it is asked first");
  let others = 0;
  for (;;) {
    const { item } = ask(s, "correct", rng);
    s.steps = 0;
    if (item.key === "Z") break;
    others++;
    assert.ok(others <= 5, "Z should be back after at most 5 others");
  }
  assert.ok(others >= 3 && others <= 5, "gap was " + others);
});

test("the same item is never asked twice in a row, over thousands of random questions", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = seeded(seed);
    let s = E.createState();
    let prev = null;
    for (let i = 0; i < 1000; i++) {
      if (s.status === "levelComplete") {
        s = E.createState(E.toProgress(s));
        prev = null;
      }
      const item = E.nextQuestion(s, rng);
      if (prev !== null) assert.notEqual(item.key, prev, "repeat at step " + i + " seed " + seed);
      prev = item.key;
      E.applyVerdict(s, rng() < 0.6 ? "correct" : "incorrect", rng);
    }
  }
});

test("the same item is not asked straight after a 'Let's try again'", () => {
  const rng = seeded(14);
  const s = E.createState({ level: 1, difficulty: 2 });
  let lastKey;
  for (let i = 0; i < 3; i++) lastKey = ask(s, "incorrect", rng).item.key;
  const next = E.nextQuestion(s, rng);
  assert.notEqual(next.key, lastKey);
});

test("tiny pools do not hang or crash", () => {
  const levels = [
    { id: 1, name: "Tiny", difficulties: [{ id: 1, name: "two", items: ["a", "b"] }, { id: 2, name: "one", items: ["z"] }] },
  ];
  const rng = seeded(15);
  const s = E.createState({}, levels);
  for (let i = 0; i < 50; i++) {
    E.nextQuestion(s, rng);
    E.applyVerdict(s, i % 3 === 0 ? "incorrect" : "correct", rng);
    if (s.status === "levelComplete") break;
  }
  const one = E.createState({ level: 1, difficulty: 2 }, levels);
  assert.equal(E.nextQuestion(one, rng).key, "z");
  E.applyVerdict(one, "incorrect", rng);
  assert.equal(E.nextQuestion(one, rng).key, "z"); // nothing else to ask
});

test("progress round-trips through toProgress and createState", () => {
  const s = E.createState();
  const rng = seeded(16);
  for (let i = 0; i < GOAL; i++) ask(s, "correct", rng); // now on D2
  ask(s, "correct", rng);
  const saved = JSON.parse(JSON.stringify(E.toProgress(s)));
  const back = E.createState(saved);
  assert.equal(E.currentDifficulty(back).id, 2);
  assert.equal(back.covered["1:1"].length, GOAL);
  assert.equal(back.covered["1:2"].length, 1);
  assert.equal(back.wrongInARow, 0);
  assert.equal(back.streak, 0);
});

test("letter names are spelled out for the phone's voice", () => {
  const items = E.poolOf(E.createState());
  assert.equal(items.length, 26);
  assert.equal(items[0].display, "A");
  assert.deepEqual(["A", "b", "S", "w"].map((l) => E.normalizeItem(l).heard), ["ay", "bee", "ess", "double you"]);
});

test("every question in every level has a recording slot, and each slot is listed once", () => {
  const ids = E.VOICES.flatMap((g) => g.clips.map((c) => c.voice));
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z-]+$/);
  const used = new Set(E.LEVELS.flatMap((l) => l.difficulties.flatMap((d) => d.items.map((i) => E.normalizeItem(i).voice))));
  assert.deepEqual([...used].sort(), [...ids].sort());
  for (const id of ids) assert.ok(require("node:fs").existsSync(`${__dirname}/../public/voices/${id}.mp3`), `no default clip for ${id}: run node tools/default-voices.mjs`);
  assert.equal(E.normalizeItem("A").voice, E.normalizeItem("a").voice, "A and a have the same name");
});

test("level config is data-driven: unknown saved level/difficulty fall back safely", () => {
  const s = E.createState({ level: 99, difficulty: 99 });
  assert.equal(E.currentLevel(s).id, 1);
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("every question: three different choices, the right one included, never two that sound alike", () => {
  const rng = seeded(31);
  for (const level of E.LEVELS) for (const diff of level.difficulties) {
    assert.ok(diff.listen, `level ${level.id} difficulty ${diff.id} has listening config`);
    const s = E.createState({ level: level.id, difficulty: diff.id });
    for (let i = 0; i < 400; i++) {
      const it = E.nextQuestion(s, rng);
      s.steps = 0;
      assert.equal(it.choices.length, 3);
      assert.equal(new Set(it.choices.map((c) => c.key)).size, 3, "choices are different");
      assert.ok(it.choices.some((c) => c.key === it.key), "the right answer is among them");
      const group = diff.listen.group;
      const groups = it.choices.map((c) => group(c));
      assert.equal(new Set(it.choices.map((c) => c.display)).size, 3, "no two tiles look the same");
      assert.equal(new Set(groups).size, 3, `choices ${it.choices.map((c) => c.display)} sound alike`);
      assert.ok(it.prompt && it.heard);
      E.applyVerdict(s, "correct", rng);
    }
  }
});

test("letters that sound alike are never offered together (B D P T V, M N, F S...)", () => {
  const rng = seeded(32);
  const s = E.createState({ level: 1, difficulty: 1 });
  for (let i = 0; i < 300; i++) {
    const item = E.poolOf(s)[i % 26];
    const ch = E.listenChoices(s, item, rng).map((c) => c.key).join("");
    for (const bad of ["BD", "DB", "BP", "PB", "TD", "DT", "MN", "NM", "FS", "SF", "BV", "VB", "CZ", "ZC", "BT"]) {
      const letters = ch.split("");
      assert.ok(!(letters.includes(bad[0]) && letters.includes(bad[1])), `${ch} has similar-sounding ${bad}`);
    }
  }
});

test("a vowel listening question never offers two tiles that both read 'a' (long a and short a)", () => {
  const rng = seeded(43), s = E.createState({ level: 3, difficulty: 2 });
  for (const it of E.poolOf(s)) for (let i = 0; i < 50; i++) {
    const ch = E.listenChoices(s, it, rng);
    assert.equal(new Set(ch.map((c) => c.display)).size, 3);
  }
});
