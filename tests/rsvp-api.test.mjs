import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(path, overrides = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((id) => id in overrides ? overrides[id] : require(id), module, module.exports);
  return module.exports;
}
const rsvp = load("lib/rsvp.ts");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const guest = { name: "Rahul", mobile: "9876543210", attending: true, guests: 3, veg: 2, nonveg: 1, message: "See you soon" };
function fixture() {
  const event = { status: "published", deadline: "2099-01-01", meals: "both" };
  let record;
  let closeDuringTransaction = false;
  const ref = { get: async () => ({ exists: true, data: () => ({ ...event }) }), collection: () => ({ doc: () => ({ response: true }), orderBy: () => ({ get: async () => ({ docs: record ? [{ id: hash(guest.mobile), data: () => record }] : [] }) }) }) };
  const server = {
    hash, eventRef: () => ref,
    jsonBody: (request) => request.json(), rateLimit: async () => {},
    managedEvent: async (request) => { if (request.headers.get("authorization") !== "Bearer host") throw new rsvp.RsvpError("Access denied", 403); return { ref }; },
    failure: (err) => Response.json({ error: err.message }, { status: err.status || 503 }),
    reply: (data) => Response.json(data),
    database: () => ({ runTransaction: async (work) => {
      if (closeDuringTransaction) event.status = "closed";
      await work({ get: async (target) => target === ref ? { exists: true, data: () => event } : { exists: Boolean(record), data: () => record }, set: (_, value) => { record = value; } });
    } }),
  };
  const route = load("app/api/rsvp/events/[id]/responses/route.ts", { "@/lib/rsvp": rsvp, "@/lib/rsvp-server": server });
  const ctx = { params: Promise.resolve({ id: "test-engagement" }) };
  const post = (data = guest, cookie) => route.POST(new Request("https://tentwala.test/api/rsvp/events/test-engagement/responses", { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(data) }), ctx);
  return { route, ctx, post, event, record: () => record, closeOnWrite: () => { closeDuringTransaction = true; } };
}
test("first response receives a private edit cookie; same browser can update without duplication", async () => {
  const f = fixture();
  const first = await f.post(); assert.equal(first.status, 200);
  const cookie = first.headers.get("set-cookie"); assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=lax/i);
  const token = cookie.split(";")[0].split("=")[1]; assert.equal(f.record().editHash, hash(token));
  const update = await f.post({ ...guest, guests: 4, veg: 3 }, cookie.split(";")[0]);
  assert.equal(update.status, 200); assert.equal(f.record().guests, 4);
});
test("knowing a mobile number does not authorize overwriting an existing RSVP", async () => {
  const f = fixture(); await f.post();
  const second = await f.post({ ...guest, name: "Someone else" });
  assert.equal(second.status, 409); assert.equal(f.record().name, guest.name);
  const forged = await f.post(guest, "rsvp_test-engagement=forged-token"); assert.equal(forged.status, 409);
});
test("draft, closed and expired events reject submissions", async () => {
  for (const status of ["draft", "closed"]) { const f = fixture(); f.event.status = status; assert.equal((await f.post()).status, 403); assert.equal(f.record(), undefined); }
  const f = fixture(); f.event.deadline = "2000-01-01"; assert.equal((await f.post()).status, 403);
});
test("closing an event during submission is checked inside the transaction", async () => {
  const f = fixture(); f.closeOnWrite(); assert.equal((await f.post()).status, 403); assert.equal(f.record(), undefined);
});
test("response lists require host authorization and never expose edit hashes", async () => {
  const f = fixture(); await f.post();
  const denied = await f.route.GET(new Request("https://tentwala.test/responses"), f.ctx); assert.equal(denied.status, 403);
  const allowed = await f.route.GET(new Request("https://tentwala.test/responses", { headers: { Authorization: "Bearer host" } }), f.ctx);
  const data = await allowed.json(); assert.equal(data.responses[0].name, guest.name); assert.equal("editHash" in data.responses[0], false);
});
test("server requires verified identities and isolates host event ownership", async () => {
  let token = { uid: "host", email: "host@example.com", email_verified: true };
  const server = load("lib/rsvp-server.ts", {
    "@/lib/rsvp": rsvp,
    "firebase-admin/app": { getApps: () => [{ name: "rsvp" }] },
    "firebase-admin/auth": { getAuth: () => ({ verifyIdToken: async () => token }) },
    "firebase-admin/firestore": { getFirestore: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ hostEmail: "another@example.com" }) }) }) }) }) },
    "firebase-admin/storage": {},
  });
  const request = new Request("https://tentwala.test/manage", { headers: { Authorization: "Bearer test" } });
  await assert.rejects(() => server.identity(new Request("https://tentwala.test/manage")), (err) => err.status === 401);
  token.email_verified = false;
  await assert.rejects(() => server.identity(request), (err) => err.status === 403);
  token.email_verified = true;
  await assert.rejects(() => server.managedEvent(request, "test-event"), (err) => err.status === 403);
  token.email = "another@example.com";
  assert.equal((await server.managedEvent(request, "test-event")).user.email, "another@example.com");
});

test("request limits apply to streamed bodies without a Content-Length header", async () => {
  const server = load("lib/rsvp-server.ts", { "@/lib/rsvp": rsvp });
  const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(10_000)); controller.enqueue(new Uint8Array(10_000)); controller.close(); } });
  const request = new Request("https://tentwala.test/responses", { method: "POST", body, duplex: "half" });
  assert.equal(request.headers.has("content-length"), false);
  await assert.rejects(() => server.jsonBody(request), (err) => err.status === 413);
  const valid = new Request("https://tentwala.test/responses", { method: "POST", body: JSON.stringify(guest) });
  assert.equal((await server.jsonBody(valid)).name, guest.name);
  const invalid = new Request("https://tentwala.test/responses", { method: "POST", body: "[1,2,3]" });
  await assert.rejects(() => server.jsonBody(invalid), (err) => err.status === 400);
});

test("server credential failures are not reported as expired user sessions", async () => {
  let failure = Object.assign(new Error("No application credentials"), { code: "app/invalid-credential" });
  const server = load("lib/rsvp-server.ts", {
    "@/lib/rsvp": rsvp,
    "firebase-admin/app": { getApps: () => [{ name: "rsvp" }] },
    "firebase-admin/auth": { getAuth: () => ({ verifyIdToken: async () => { throw failure; } }) },
  });
  const request = new Request("https://tentwala.test/manage", { headers: { Authorization: "Bearer test" } });
  await assert.rejects(() => server.identity(request), (err) => err.status === 503 && /credentials/.test(err.message) && !/session has expired/.test(err.message));
  failure = Object.assign(new Error("Expired token"), { code: "auth/id-token-expired" });
  await assert.rejects(() => server.identity(request), (err) => err.status === 401 && /session has expired/.test(err.message));
  failure = Object.assign(new Error("Backend unavailable"), { code: "auth/internal-error" });
  await assert.rejects(() => server.identity(request), (err) => err.status === 503 && !/session has expired/.test(err.message));
});
