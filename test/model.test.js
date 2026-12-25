import assert from "node:assert/strict";
import { test } from "node:test";
import { accounts, band, clock, countdown, current, details, elapsed, isStale, slots } from "../mods/usage/model.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 0, 21, 12, 0).getTime();

const FIVE_HOURS = { id: "5h", durationMs: 5 * HOUR };
const WEEK = { id: "7d", durationMs: 7 * DAY };
const MONTH = { id: "monthly" };

const limit = (window, amount, scope = {}) => ({ id: "limit", label: "Extra usage", scope, window, amount });
const report = (provider, limits, email) => ({ provider, fetchedAt: NOW, metadata: { email }, limits });
const usage = (limits) =>
  accounts({ reports: [report("anthropic", limits)] }).flatMap(({ windows }) =>
    windows.map(({ tag, used }) => [tag, used]),
  );

test("an account-wide limit wins over a model limit", () => {
  const spark = limit(FIVE_HOURS, { usedFraction: 0.9 }, { modelId: "spark" });
  assert.deepEqual(usage([spark, limit(FIVE_HOURS, { usedFraction: 0.2 })]), [["5h", 0.2]]);
});

test("a provider with only tier limits keeps the most used one per window", () => {
  const tier = { tier: "pro" };
  const limits = [0.1, 0.4, 0.3].map((usedFraction) => limit(MONTH, { usedFraction }, tier));
  assert.deepEqual(usage(limits), [["mo", 0.4]]);
});

test("limits that measure nothing are skipped", () => {
  const balance = limit(MONTH, { used: 12, unit: "usd" });
  const creditOff = limit({ id: "prepaid" }, { used: 0, limit: 0, usedFraction: 1, unit: "usd" });
  const uncertain = { ...limit(MONTH, { usedFraction: 1 }), status: "unknown" };
  assert.deepEqual(accounts({ reports: [report("cursor", [balance, creditOff, uncertain])] }), []);
  assert.deepEqual(accounts({ reports: [] }), []);
});

test("a limit without a window shows only when there is no other", () => {
  const extra = limit(undefined, { usedFraction: 0.95 });
  assert.deepEqual(usage([extra, limit(WEEK, { usedFraction: 0.1 })]), [["7d", 0.1]]);
  const [account] = accounts({ reports: [report("anthropic", [extra])] });
  assert.equal(details(account, NOW), "Claude\nExtra usage: 95% used\nUpdated <1m ago");
});

test("a window id gives the duration when omp leaves it out", () => {
  const [{ windows }] = accounts({
    reports: [report("kimi-code", [limit({ id: "7d", resetsAt: NOW + 5 * DAY }, { usedFraction: 0.6 })])],
  });
  assert.equal(windows[0].tag, "7d");
  assert.equal(band(windows[0], NOW), "warn");
});

test("a partial refill has no pace", () => {
  const [{ windows }] = accounts({
    reports: [report("synthetic", [limit({ ...WEEK, resetsAt: NOW + 2 * HOUR, resetLabel: "regen" }, { usedFraction: 0.6 })])],
  });
  assert.equal(elapsed(windows[0], NOW), null);
  assert.equal(
    details({ name: "Synthetic", fetchedAt: NOW, windows }, NOW),
    "Synthetic\n7d: 60% used, regen 14:00 (in 2h)\nUpdated <1m ago",
  );
});

test("used comes from the best available amount and stays in range", () => {
  const cases = [
    [{ usedFraction: 0.2, used: 9, limit: 10 }, 0.2],
    [{ used: 5, limit: 20, unit: "percent" }, 0.25],
    [{ used: 50, unit: "percent" }, 0.5],
    [{ remainingFraction: 0.25 }, 0.75],
    [{ usedFraction: 1.2 }, 1],
    [{ remainingFraction: 1.5 }, 0],
  ];
  for (const [amount, used] of cases) assert.deepEqual(usage([limit(WEEK, amount)]), [["7d", used]]);
});

test("windows sort by duration, unknown last", () => {
  const limits = [MONTH, WEEK, { id: "credits" }, FIVE_HOURS].map((window) => limit(window, { usedFraction: 0 }));
  assert.deepEqual(usage(limits).map(([tag]) => tag), ["5h", "7d", "mo", ""]);
});

test("accounts sort by name, then owner, and show the owner only when a provider has several", () => {
  const limits = [limit(WEEK, { usedFraction: 0 })];
  const reports = [
    report("openai-codex", limits, "c@x.dev"),
    report("anthropic", limits, "b@x.dev"),
    report("anthropic", limits, "a@x.dev"),
    report("mystery", limits, "d@x.dev"),
  ];
  assert.deepEqual(
    accounts({ reports }).map(({ name, owner }) => [name, owner]),
    [["Claude", "a@x.dev"], ["Claude", "b@x.dev"], ["Codex", undefined], ["mystery", undefined]],
  );
});

test("accounts without an email still get distinct owners", () => {
  const limits = [limit(WEEK, { usedFraction: 0 })];
  const owners = (...metadata) =>
    accounts({ reports: metadata.map((data) => ({ ...report("anthropic", limits), metadata: data })) })
      .map(({ owner }) => owner);
  assert.deepEqual(owners({ credentialId: 2 }, { credentialId: 1 }), ["#1", "#2"]);
  assert.deepEqual(
    owners({ email: "a@x.dev", orgName: "Work" }, { email: "a@x.dev", orgName: "Home" }),
    ["a@x.dev, Home", "a@x.dev, Work"],
  );
});

test("a single long window goes to the right slot", () => {
  const short = { tag: "5h", durationMs: 5 * HOUR };
  const long = { tag: "7d", durationMs: 7 * DAY };
  const month = { tag: "mo" };
  assert.deepEqual(slots([]), [undefined, undefined]);
  assert.deepEqual(slots([short]), [short, undefined]);
  assert.deepEqual(slots([long]), [undefined, long]);
  assert.deepEqual(slots([month]), [undefined, month]);
  assert.deepEqual(slots([short, long, month]), [short, long]);
});

test("elapsed is clamped, and null without a reset or duration", () => {
  const durationMs = 4 * HOUR;
  assert.equal(elapsed({ durationMs, resetsAt: NOW + HOUR }, NOW), 0.75);
  assert.equal(elapsed({ durationMs, resetsAt: NOW - HOUR }, NOW), 1);
  assert.equal(elapsed({ durationMs, resetsAt: NOW + 5 * HOUR }, NOW), 0);
  assert.equal(elapsed({ durationMs }, NOW), null);
  assert.equal(elapsed({ resetsAt: NOW }, NOW), null);
});

test("band depends on usage, and on pace from half used", () => {
  const early = { durationMs: 4 * HOUR, resetsAt: NOW + 3 * HOUR };
  const late = { durationMs: 4 * HOUR, resetsAt: NOW + HOUR };
  const cases = [
    [0.4999, early, "ok"],
    [0.5, early, "warn"],
    [0.5, late, "ok"],
    [0.5, {}, "ok"],
    [0.7499, {}, "ok"],
    [0.75, late, "warn"],
    [0.75, {}, "warn"],
    [0.9, late, "crit"],
    [1, {}, "crit"],
  ];
  for (const [used, window, expected] of cases) assert.equal(band({ ...window, used }, NOW), expected);
});

test("a reading ends at its reset", () => {
  const spent = { tag: "5h", used: 1, durationMs: 5 * HOUR, resetsAt: NOW };
  const account = { name: "Codex", fetchedAt: NOW - 3 * MINUTE, windows: [spent] };
  assert.deepEqual(current(account, NOW - 1).windows, [spent]);

  const after = current(account, NOW);
  assert.equal(after.windows[0].used, 0);
  assert.equal(band(after.windows[0], NOW), "ok");
  assert.equal(details(after, NOW), "Codex\n5h: reset, waiting for new data\nUpdated 3m ago");

  const refill = { ...spent, resetLabel: "regen" };
  assert.deepEqual(current({ windows: [refill] }, NOW).windows, [refill]);
});

test("countdown rounds down and drops zero units", () => {
  const cases = [
    [59_000, "<1m"],
    [MINUTE, "1m"],
    [HOUR - 1, "59m"],
    [60 * MINUTE, "1h"],
    [4 * HOUR - 1, "3h59m"],
    [DAY - 1, "23h59m"],
    [DAY, "1d"],
    [2 * DAY + 7 * HOUR + 59 * MINUTE, "2d7h"],
  ];
  for (const [ms, expected] of cases) assert.equal(countdown(ms), expected);
});

test("clock shows less detail for later times", () => {
  const cases = [
    [new Date(2026, 0, 21, 22, 50), "22:50"],
    [new Date(2026, 0, 22, 9, 5), "09:05"],
    [new Date(2026, 0, 22, 12, 0), "Thu 12:00"],
    [new Date(2026, 0, 26, 2, 0), "Mon 02:00"],
    [new Date(2026, 0, 28, 12, 0), "Jan 28"],
  ];
  for (const [date, expected] of cases) assert.equal(clock(date.getTime(), NOW), expected);
});

test("an account is stale after more than 15 minutes", () => {
  assert.equal(isStale({ fetchedAt: NOW - 15 * MINUTE }, NOW), false);
  assert.equal(isStale({ fetchedAt: NOW - 15 * MINUTE - 1 }, NOW), true);
});

test("details show pace and warn when the quota runs out early", () => {
  const windows = [
    { tag: "5h", used: 0.29, durationMs: 5 * HOUR, resetsAt: NOW + 3 * HOUR + 56 * MINUTE },
    { tag: "7d", used: 0.835, durationMs: 7 * DAY, resetsAt: NOW + 42 * HOUR },
  ];
  assert.equal(
    details({ name: "Claude", owner: "me@x.dev", fetchedAt: NOW - 2 * MINUTE, windows }, NOW),
    [
      "Claude (me@x.dev)",
      "5h: 29% used, resets 15:56 (in 3h56m)",
      "Now: 1h4m of 5h",
      "7d: 83% used, resets Fri 06:00 (in 1d18h)",
      "Now: day 6 of 7. Runs out about 17h before reset",
      "Updated 2m ago",
    ].join("\n"),
  );
});

test("details leave out unknown parts and never round up to 100%", () => {
  const windows = [
    { tag: "5h", used: 0.996, durationMs: 5 * HOUR, resetsAt: NOW + 1000 },
    { tag: "", label: "Bonus", used: 0.1 },
  ];
  assert.equal(
    details({ name: "Codex", fetchedAt: NOW, windows }, NOW),
    ["Codex", "5h: 99% used, resets 12:00 (in <1m)", "Now: 4h59m of 5h", "Bonus: 10% used", "Updated <1m ago"].join("\n"),
  );
});
