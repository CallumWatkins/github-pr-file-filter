const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Load the same scripts that Chrome loads in its isolated content-script world.
const context = vm.createContext({});
for (const file of ["vendor/ignore.js", "comparison.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);
}
const {select, totals} = vm.runInContext("PRComparison", context);
const matcher = pattern => context.PRFilePatterns.create({ignorecase: false}).add(pattern);
const rules = ["*.test.ts", "__tests__/"].map(matcher);
const summary = new Map([
  ["src/auth.ts", {linesAdded: 10, linesDeleted: 4}],
  ["src/auth.test.ts", {linesAdded: 3, linesDeleted: 1}],
  ["__tests__/auth.test.ts", {linesAdded: 7, linesDeleted: 2}],
  ["lib/__tests__/fixtures/data.json", {linesAdded: 2, linesDeleted: 6}]
]);

test("overlapping rules count each matching file once in the footer and line totals", () => {
  const result = select(summary.keys(), rules, true);
  assert.deepEqual([...result.counts], [2, 2]);
  assert.equal(result.matched, 3);
  assert.deepEqual({...totals(result.visible, summary, new Map())}, {added: 12, removed: 9, missing: 0});
});

test("inversion changes the visible lines while preserving counts within native search", () => {
  const eligible = [...summary.keys()].filter(file => file.includes("auth"));
  const hidden = select(eligible, rules, false);
  const inverted = select(eligible, rules, true);
  assert.deepEqual([...hidden.visible], ["src/auth.ts"]);
  assert.deepEqual([...hidden.counts], [2, 1]);
  assert.deepEqual([...inverted.counts], [...hidden.counts]);
  assert.deepEqual({...totals(hidden.visible, summary, new Map())}, {added: 10, removed: 4, missing: 0});
  assert.deepEqual({...totals(inverted.visible, summary, new Map())}, {added: 10, removed: 3, missing: 0});
});

test("zero visible files have zero totals and an unavailable statistic is distinct from zero", () => {
  const empty = select(summary.keys(), [matcher("no-such-file")], true);
  assert.equal(empty.visible.size, 0);
  assert.deepEqual({...totals(empty.visible, summary, new Map())}, {added: 0, removed: 0, missing: 0});
  const paths = ["logo.png", "unloaded.ts"];
  const cardStats = new Map([["logo.png", {linesAdded: 0, linesDeleted: 0}]]);
  assert.equal(totals(paths, summary, cardStats).missing, 1);
});

test("rooted paths, case-sensitive filename globs and recursive folders follow Git syntax", () => {
  assert.equal(matcher("/generated/").ignores("pkg/generated/file.ts"), false);
  assert.equal(matcher("/generated/").ignores("generated/file.ts"), true);
  assert.equal(matcher("*.test.tsx").ignores("pkg/a.test.tsx"), true);
  assert.equal(matcher("*.test.tsx").ignores("pkg/a.TEST.tsx"), false);
  assert.equal(matcher("__tests__/").ignores("a/b/__tests__/fixtures/.hidden/data"), true);
  assert.equal(matcher("__tests__/").ignores("__tests__/root.ts"), true);
});

test("single-file navigation skips hidden neighbours in both directions and wraps", () => {
  const step = vm.runInContext("PRComparison.stepFile", context);
  const order = Array.from({length: 656}, (_, i) => "file-" + i);
  const visible = new Set([order[2], order[130], order[650]]);
  assert.equal(step(order, visible, order[0], 1), order[2]);
  assert.equal(step(order, visible, order[2], 1), order[130]);
  assert.equal(step(order, visible, order[650], -1), order[130]);
  assert.equal(step(order, visible, order[2], -1), order[650]);
  assert.equal(step(order, visible, order[650], 1), order[2]);
  assert.equal(step(order, new Set([order[2]]), order[2], 1), order[2]);
  assert.equal(step(order, new Set(), order[2], 1), null);
});

test("pausing preserves a repository’s saved rules and inversion across edits and resume", async () => {
  const key = "review-filter:example/repo";
  const storage = {[key]: {rules: ["*.test.ts"], inverted: true}};
  const worker = vm.createContext({
    chrome: {
      storage: {local: {get: async () => storage, set: async change => Object.assign(storage, change)}},
      runtime: {onMessage: {addListener() {}}}
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "settings.js"), "utf8"), worker);
  const update = vm.runInContext("update", worker);
  await update(key, {action: "pause", value: true});
  await update(key, {action: "save", pattern: "__tests__/"});
  assert.equal(storage[key].paused, true);
  assert.equal(storage[key].inverted, true);
  await update(key, {action: "pause", value: false});
  assert.deepEqual([...storage[key].rules], ["*.test.ts", "__tests__/"]);
  assert.equal(storage[key].inverted, true);
  assert.equal(storage[key].paused, false);

  await update(key, {action: "pause", value: true});
  for (const previous of ["*.test.ts", "__tests__/"]) await update(key, {action: "remove", previous});
  assert.equal(storage[key].paused, false);
  assert.equal(storage[key].inverted, false);
});
