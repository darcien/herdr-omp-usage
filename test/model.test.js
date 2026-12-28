import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, countdown } from "../mods/usage/format.js";
import { accounts, band, current, elapsed, isStale, slots } from "../mods/usage/limits.js";
import { details } from "../mods/usage/model.js";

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
  accounts({ reports: [report("anthropic", limits)] }).flatMap(({ limits: found }) =>
    slots(found).map(({ tag, used }) => [tag, used]),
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
  assert.deepEqual(details(account, NOW).blocks, [
    { name: "Extra usage", amount: "95%", unit: "used", tone: "crit", lines: [], notes: [] },
  ]);
});

test("a window id gives the duration when omp leaves it out", () => {
  const [{ limits }] = accounts({
    reports: [report("kimi-code", [limit({ id: "7d", resetsAt: NOW + 5 * DAY }, { usedFraction: 0.6 })])],
  });
  assert.equal(limits[0].tag, "7d");
  assert.equal(band(limits[0], NOW), "warn");
});

test("a partial refill has no pace", () => {
  const [{ limits }] = accounts({
    reports: [report("synthetic", [limit({ ...WEEK, resetsAt: NOW + 2 * HOUR, resetLabel: "regen" }, { usedFraction: 0.6 })])],
  });
  assert.equal(elapsed(limits[0], NOW), null);
  assert.deepEqual(details({ limits, freeResets: { count: 0, expiries: [] }, fetchedAt: NOW }, NOW).blocks[0], {
    name: "7d", amount: "60%", unit: "used", tone: "ok",
    lines: [{ text: "Refills in 2h", date: "2026-01-21 14:00", tone: "ok" }],
    notes: [],
  });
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
  const [account] = accounts({ reports: [report("anthropic", limits)] });
  assert.deepEqual(account.limits.map(({ tag }) => tag), ["5h", "7d", "mo", ""]);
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

test("a row shows at most the two shortest windows", () => {
  const short = { id: "5h", tag: "5h", durationMs: 5 * HOUR };
  const long = { id: "7d", tag: "7d", durationMs: 7 * DAY };
  const month = { id: "monthly", tag: "mo" };
  assert.deepEqual(slots([short]), [short]);
  assert.deepEqual(slots([long]), [long]);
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
  const spent = { name: "5h", used: 1, durationMs: 5 * HOUR, resetsAt: NOW };
  const account = { name: "Codex", fetchedAt: NOW, freeResets: { count: 0, expiries: [] }, limits: [spent] };
  assert.deepEqual(current(account, NOW - 1).limits, [spent]);

  assert.deepEqual(details(current(account, NOW), NOW + 3 * MINUTE).blocks, [
    {
      name: "5h", amount: "", unit: "No data yet", tone: "ok",
      lines: [{ text: "Reset 3m ago", date: "2026-01-21 12:00", tone: "ok" }],
      notes: [],
    },
  ]);

  const refill = { ...spent, resetLabel: "regen" };
  assert.deepEqual(current({ limits: [refill] }, NOW).limits, [refill]);
});

test("an unused window is ready, not counting down", () => {
  const settled = (limit, now = NOW) => current(account([limit]), now).limits[0];
  const rolling = { ...five, used: 0, resetsAt: NOW + 5 * HOUR };
  const unknown = { ...five, used: 0, resetsAt: undefined };
  for (const limit of [rolling, unknown]) {
    const value = settled(limit);
    assert.equal(value.ready, true);
    assert.equal(elapsed(value, NOW), null);
    const [block] = details(account([value]), NOW).blocks;
    assert.deepEqual([block.amount, block.unit, block.lines], ["0%", "used", [{ text: "Starts when you use it", tone: "ok" }]]);
  }
  assert.equal(settled(rolling, NOW + 6 * HOUR).resetAt, undefined);

  const counting = [
    { ...five, used: 0 },
    { ...week, used: 0 },
    { ...rolling, used: 0.01 },
    { ...rolling, resetLabel: "regen" },
    { name: "mo", tag: "mo", used: 0 },
  ];
  for (const limit of counting) assert.deepEqual(settled(limit), limit);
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

const account = (limits, extra) => ({ name: "Codex", fetchedAt: NOW, freeResets: { count: 0, expiries: [] }, limits, ...extra });
const notes = (limit) => details(account([limit]), NOW).blocks[0].notes.map(({ tone, text }) => [tone, text]);
const five = { name: "5h", tag: "5h", used: 0.29, durationMs: 5 * HOUR, resetsAt: NOW + 4 * HOUR };
const week = { name: "7d", tag: "7d", used: 0.83, durationMs: 7 * DAY, resetsAt: NOW + 43 * HOUR };

test("details give each limit its use, reset and advice", () => {
  assert.deepEqual(details(account([five, week], { provider: "openai-codex" }), NOW), {
    title: "Codex",
    owner: undefined,
    age: "Updated just now",
    blocks: [
      {
        name: "5h", amount: "29%", unit: "used", tone: "ok",
        lines: [{ text: "Resets in 4h", date: "2026-01-21 16:00", tone: "ok" }],
        notes: [],
      },
      {
        name: "7d", amount: "83%", unit: "used", tone: "warn",
        lines: [{ text: "Resets in 1d19h", date: "2026-01-23 07:00", tone: "ok" }],
        notes: [{ tone: "ok", text: "9% per day left" }, { tone: "warn", text: "May run out early" }],
      },
    ],
  });
});

test("a long limit says what is left per day, until its last day", () => {
  assert.deepEqual(notes({ ...week, used: 0.02 }), [["ok", "54% per day left"]]);
  assert.deepEqual(notes({ ...week, used: 0.995 })[0], ["ok", "<1% per day left"]);
  assert.deepEqual(notes({ ...week, resetsAt: NOW + 23 * HOUR }), []);
  assert.deepEqual(notes({ ...week, used: 1 }), []);
});

test("a run-out warning needs a coloured limit that is ahead of the clock", () => {
  assert.deepEqual(notes({ ...five, used: 0.4 }), []);
  assert.deepEqual(notes({ ...five, used: 0.8, resetsAt: NOW + 0.5 * HOUR }), []);
  assert.deepEqual(notes({ ...five, used: 1 }), []);
  assert.deepEqual(notes({ ...five, used: 0.6 }), [["warn", "May run out early"]]);
  assert.deepEqual(notes({ ...five, used: 0.95 }), [["crit", "May run out early"]]);
});

test("free resets show every expiry, soonest first and yellow on the last day", () => {
  const credits = (...hours) =>
    hours.map((hour) => ({ status: "available", expiresAt: new Date(NOW + hour * HOUR).toISOString() }));
  const read = (resetCredits, now = NOW) => {
    const reports = [{ ...report("openai-codex", [limit(WEEK, { usedFraction: 0 })]), resetCredits }];
    const [, block] = details(accounts({ reports })[0], now).blocks;
    return block && [block.name, block.amount, ...block.lines.map(({ text, date, tone }) => `${text}, ${date}, ${tone}`)];
  };
  const soon = "Expires in 21h, 2026-01-22 09:00, warn";
  const later = "Expires in 12d4h, 2026-02-02 16:00, ok";
  assert.equal(read(undefined), undefined);
  assert.equal(read({ availableCount: 0, credits: [] }), undefined);
  assert.deepEqual(read({ availableCount: 1 }), ["Free reset", "1"]);
  assert.deepEqual(read({ availableCount: 1, credits: credits(21) }), ["Free reset", "1", soon]);
  assert.deepEqual(read({ availableCount: 2, credits: credits(292, 21) }), ["Free resets", "2", soon, later]);
  assert.equal(read({ availableCount: 1, credits: credits(21) }, NOW + 21 * HOUR), undefined);
  assert.deepEqual(read({ availableCount: 2, credits: credits(21, 292) }, NOW + 21 * HOUR).slice(0, 2), ["Free reset", "1"]);
  const redeemed = { status: "redeemed", expiresAt: new Date(NOW + HOUR).toISOString() };
  assert.deepEqual(read({ availableCount: 1, credits: [redeemed, ...credits(292)] }), ["Free reset", "1", later]);
});

test("details list the limits that the row hides, each with its own name", () => {
  const amount = { usedFraction: 0.1 };
  const limits = [
    { ...limit(WEEK, amount, { tier: "fable" }), label: "Claude 7 Day (Fable)" },
    { ...limit(WEEK, amount), label: "Claude 7 Day" },
    { ...limit(WEEK, amount), label: "Other Models" },
    limit(undefined, amount),
  ];
  const [value] = accounts({ reports: [report("anthropic", limits)] });
  assert.deepEqual(details(value, NOW).blocks.map(({ name }) => name), ["7d", "Other Models", "7d Fable", "Extra usage"]);
  assert.equal(slots(value.limits).length, 1);
});

test("details always show the age of the data", () => {
  const read = (age) => details(account([five], { fetchedAt: NOW - age }), NOW).age;
  assert.equal(read(MINUTE - 1), "Updated just now");
  assert.equal(read(MINUTE), "Updated 1m ago");
  assert.equal(read(22 * MINUTE), "Updated 22m ago");
});
