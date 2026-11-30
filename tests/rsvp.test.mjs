import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
export function loadTs(path, overrides = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((id) => id in overrides ? overrides[id] : require(id), module, module.exports);
  return module.exports;
}
const rsvp = loadTs("lib/rsvp.ts");
const validEvent = { boyName: "Rohan", girlName: "Priya", date: "2027-01-12", time: "18:30", deadline: "2027-01-10", venue: "Celebration Hall", mapsUrl: "https://maps.google.com/example", message: "Join us!", meals: "both" };
const guest = { name: "Rahul Sharma", mobile: "98765 43210", attending: true, guests: 4, veg: 3, nonveg: 1, message: "Congratulations!" };

test("normalizes Indian mobile formats to the same response identity", () => {
  assert.equal(rsvp.normalizeMobile("98765 43210"), "919876543210");
  assert.equal(rsvp.normalizeMobile("+91 98765 43210"), "919876543210");
  assert.throws(() => rsvp.normalizeMobile("1234"));
  assert.throws(() => rsvp.normalizeMobile("91<script>9876543210"));
});
test("accepts complete event details and rejects impossible dates, late deadlines and unsafe URLs", () => {
  assert.equal(rsvp.validateEvent(validEvent).boyName, "Rohan");
  for (const change of [{ date: "2027-02-30" }, { deadline: "2027-01-13" }, { time: "25:01" }, { mapsUrl: "javascript:alert(1)" }, { meals: "anything" }, { boyName: "" }]) {
    assert.throws(() => rsvp.validateEvent({ ...validEvent, ...change }));
  }
});
test("mixed-family meals must match attendance and offered meal options", () => {
  assert.equal(rsvp.validateResponse(guest, "both").guests, 4);
  for (const change of [{ veg: 2 }, { guests: 51, veg: 50 }, { veg: -1, nonveg: 5 }, { guests: 1.5, veg: 1.5, nonveg: 0 }, { guests: "4" }, { attending: "yes" }]) {
    assert.throws(() => rsvp.validateResponse({ ...guest, ...change }, "both"));
  }
  assert.throws(() => rsvp.validateResponse(guest, "veg"));
  assert.throws(() => rsvp.validateResponse(guest, "nonveg"));
  assert.equal(rsvp.validateResponse({ ...guest, veg: 4, nonveg: 0 }, "veg").veg, 4);
});
test("declining always stores zero guests and meals", () => {
  const result = rsvp.validateResponse({ ...guest, attending: false }, "both");
  assert.deepEqual([result.guests, result.veg, result.nonveg], [0, 0, 0]);
});
test("deadline includes the complete selected day in India and rejects drafts/closed events", () => {
  const event = { deadline: "2027-01-10", status: "published" };
  assert.equal(rsvp.isRsvpOpen(event, new Date("2027-01-10T18:29:59.999Z")), true);
  assert.equal(rsvp.isRsvpOpen(event, new Date("2027-01-10T18:30:00.000Z")), false);
  assert.equal(rsvp.isRsvpOpen({ ...event, status: "draft" }, new Date("2027-01-09")), false);
  assert.equal(rsvp.isRsvpOpen({ ...event, status: "closed" }, new Date("2027-01-09")), false);
});
test("CSV quotes embedded commas, newlines, quotes and neutralizes spreadsheet formulas", () => {
  assert.equal(rsvp.csvCell('Hello, "couple"\nBest wishes'), '"Hello, ""couple""\nBest wishes"');
  for (const value of ["=1+1", "+919876543210", "-1+1", "@SUM(A1)", "\t=HYPERLINK(1)"]) {
    assert.ok(rsvp.csvCell(value).startsWith('"\''));
  }
});
