// API tests: accounts, login lockout, progress, and the teacher's voice recordings.
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("os");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const { createApp } = require("../server.js");

let server, base;
test.before(async () => {
  const { app } = createApp({ dbPath: ":memory:", adminPassword: "secret" });
  await new Promise((resolve) => (server = app.listen(0, "127.0.0.1", resolve)));
  base = "http://127.0.0.1:" + server.address().port;
});
test.after(() => server.close());

async function call(method, url, { body, token, admin } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (admin !== undefined) headers["X-Admin-Password"] = admin;
  const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
const register = (username, pin, avatar = "boy") => call("POST", "/api/register", { body: { username, pin, avatar } });

test("register validates input, stores the boy or girl avatar, and names are unique", async () => {
  assert.equal((await register("ab", "1234")).status, 400);
  assert.equal((await register("Asha!", "1234")).status, 400);
  assert.equal((await register("Asha", "12")).status, 400);
  assert.equal((await register("Asha", "abcd")).status, 400);
  assert.equal((await register("Asha", "1234", "dragon")).status, 400, "only boy or girl");

  const ok = await register("Asha", "1234", "girl");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.username, "Asha");
  assert.equal(ok.json.avatar, "girl");
  assert.equal(ok.json.accountId, undefined, "children are known by their name now, not an ID");
  assert.ok(ok.json.token);

  const dup = await register("asha", "9999");
  assert.equal(dup.status, 409, "names are unique, ignoring case");
});

test("login works with the right PIN, fails with the wrong one, and brings back the avatar", async () => {
  await register("Ravi", "4321", "boy");
  const bad = await call("POST", "/api/login", { body: { username: "Ravi", pin: "0000" } });
  assert.equal(bad.status, 401);
  const good = await call("POST", "/api/login", { body: { username: "ravi", pin: "4321" } });
  assert.equal(good.status, 200);
  assert.equal(good.json.username, "Ravi");
  assert.equal(good.json.avatar, "boy");
  const me = await call("GET", "/api/me", { token: good.json.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.username, "Ravi");
});

test("5 wrong PINs lock the name for a while, even for the right PIN", async () => {
  await register("Lock", "1111");
  for (let i = 0; i < 4; i++) {
    assert.equal((await call("POST", "/api/login", { body: { username: "Lock", pin: "2222" } })).status, 401);
  }
  const fifth = await call("POST", "/api/login", { body: { username: "Lock", pin: "2222" } });
  assert.equal(fifth.status, 429);
  const right = await call("POST", "/api/login", { body: { username: "Lock", pin: "1111" } });
  assert.equal(right.status, 429);
  assert.ok(right.json.retryAfter > 0 && right.json.retryAfter <= 60);
});

test("logout ends the session token", async () => {
  const r = await register("Gone", "5555");
  assert.equal((await call("POST", "/api/logout", { token: r.json.token })).status, 200);
  assert.equal((await call("GET", "/api/me", { token: r.json.token })).status, 401);
  assert.equal((await call("GET", "/api/me")).status, 401);
});

test("progress is saved and comes back on the next login", async () => {
  const r = await register("Saver", "7777");
  const progress = { level: 1, difficulty: 2, covered: { "1:1": ["A", "B"], "1:2": ["a"] }, completedLevels: [], coins: 37 };
  assert.equal((await call("POST", "/api/progress", { token: r.json.token, body: progress })).status, 200);
  const again = await call("POST", "/api/login", { body: { username: "Saver", pin: "7777" } });
  assert.deepEqual(again.json.progress, progress);
  assert.equal((await call("POST", "/api/progress", { token: r.json.token, body: { level: "x" } })).status, 400);
});

test("teacher endpoints need the admin password", async () => {
  assert.equal((await call("POST", "/api/admin/check")).status, 401);
  assert.equal((await call("POST", "/api/admin/check", { admin: "nope" })).status, 401);
  assert.equal((await call("POST", "/api/admin/check", { admin: "secret" })).status, 200);
});

const wav = (n) => Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVEfmt "), Buffer.alloc(n, 7)]);
const put = (at, id, body, admin) =>
  fetch(at + "/api/voices/" + id, { method: "PUT", headers: { "Content-Type": "audio/wav", ...(admin && { "X-Admin-Password": admin }) }, body });

test("voice clips: only the teacher can save one, only for a real item, and it must be a WAV of sane size", async () => {
  assert.equal((await put(base, "name-a", wav(100))).status, 401);
  assert.equal((await put(base, "name-a", wav(100), "nope")).status, 401);
  assert.equal((await put(base, "name-1", wav(100), "secret")).status, 404);
  assert.equal((await put(base, "name-a", Buffer.from("<script>".repeat(20)), "secret")).status, 400);
  assert.equal((await put(base, "name-a", wav(2e6), "secret")).status, 413);
  assert.deepEqual((await call("GET", "/api/voices")).json.voices, {});
  assert.equal((await call("GET", "/api/voices/name-a")).status, 404);
});

test("a saved voice clip is still there after the server restarts, and saving again replaces it", async () => {
  const file = path.join(os.tmpdir(), "khel-voice-" + process.pid + ".db");
  const run = async (fn) => {
    const { app, db } = createApp({ dbPath: file, adminPassword: "secret" });
    const srv = await new Promise((r) => { const x = app.listen(0, "127.0.0.1", () => r(x)); });
    try { await fn("http://127.0.0.1:" + srv.address().port); } finally { srv.closeAllConnections(); srv.close(); db.close(); }
  };
  try {
    await run(async (at) => {
      assert.equal((await put(at, "sound-long-a", wav(50), "secret")).status, 200);
      assert.equal((await put(at, "sound-long-a", wav(100), "secret")).status, 200);
    });
    await run(async (at) => {
      const { voices } = await (await fetch(at + "/api/voices")).json();
      assert.deepEqual(Object.keys(voices), ["sound-long-a"]);
      const r = await fetch(at + "/api/voices/sound-long-a");
      assert.match(r.headers.get("content-type"), /^audio\/wav/);
      assert.deepEqual(Buffer.from(await r.arrayBuffer()), wav(100));
    });
  } finally {
    for (const f of [file, file + "-wal", file + "-shm"]) fs.rmSync(f, { force: true });
  }
});

test("an existing database from before avatars is upgraded and its children keep working as boys", () => {
  const file = path.join(os.tmpdir(), "khel-old-" + process.pid + ".db");
  const old = new Database(file);
  old.exec(`CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pin_salt TEXT NOT NULL, pin_hash TEXT NOT NULL, account_id TEXT NOT NULL UNIQUE, progress TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
    INSERT INTO accounts (username, pin_salt, pin_hash, account_id, created_at) VALUES ('Old', 's', 'h', 'ABCD', 1);`);
  old.close();
  const { db } = createApp({ dbPath: file });
  assert.equal(db.prepare("SELECT avatar FROM accounts WHERE username = 'Old'").get().avatar, "boy");
  db.close();
  for (const f of [file, file + "-wal", file + "-shm"]) fs.rmSync(f, { force: true });
});
