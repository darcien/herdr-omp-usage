import { provider } from "./providers.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UNITS = { h: HOUR, d: DAY, w: 7 * DAY };
const STALE_AFTER = 15 * MINUTE;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const clamp = (share) => Math.min(1, Math.max(0, share));
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const usedShare = ({ used, limit, usedFraction, remainingFraction, unit }) => {
  if (usedFraction !== undefined) return usedFraction;
  if (used !== undefined && limit > 0) return used / limit;
  if (used !== undefined && unit === "percent") return used / 100;
  if (remainingFraction !== undefined) return 1 - remainingFraction;
};

const isMeasured = ({ amount, status }) =>
  status !== "unknown" && amount.limit !== 0 && usedShare(amount) !== undefined;

const durationOf = ({ id, durationMs }) => {
  if (durationMs) return durationMs;
  const [, count, unit] = id.match(/^(\d+)([hdw])$/) ?? [];
  return count && count * UNITS[unit];
};

const tagOf = (id, durationMs) => {
  if (!durationMs) return /^(month|1mo)/.test(id) ? "mo" : "";
  if (durationMs < DAY) return `${Math.round(durationMs / HOUR)}h`;
  return `${Math.round(durationMs / DAY)}d`;
};

const isScoped = ({ scope }) => Boolean(scope.modelId || scope.tier);

const rankOf = (limit) => {
  if (!limit.window) return 2;
  return isScoped(limit) ? 1 : 0;
};

const nameOf = (limit, tag) => {
  if (tag && !isScoped(limit)) return tag;
  const [, model] = limit.label.match(/\((.+)\)$/) ?? [];
  return `${tag} ${model ?? limit.label}`.trim();
};

const toLimit = (limit) => {
  const { id, resetsAt, resetLabel } = limit.window ?? limit;
  const durationMs = durationOf(limit.window ?? limit);
  const tag = tagOf(id, durationMs);
  return {
    id,
    tag,
    label: limit.label,
    name: nameOf(limit, tag),
    rank: rankOf(limit),
    used: clamp(usedShare(limit.amount)),
    durationMs,
    resetsAt,
    resetLabel,
  };
};

const byRankThenDuration = (a, b) =>
  a.rank - b.rank || compare(a.durationMs ?? Infinity, b.durationMs ?? Infinity);

const nameApart = (limit, index, limits) =>
  limits.findIndex(({ name }) => name === limit.name) < index ? { ...limit, name: limit.label } : limit;

const freeResetsOf = ({ availableCount = 0, credits = [] } = {}) => ({
  count: availableCount,
  expiries: credits
    .filter(({ status, expiresAt }) => status === "available" && expiresAt)
    .map(({ expiresAt }) => Date.parse(expiresAt))
    .sort((a, b) => a - b),
});

const ownerOf = ({ email, orgName, credentialId } = {}) =>
  [email, orgName].filter(Boolean).join(", ") || `#${credentialId}`;

export const accounts = ({ reports }) => {
  const found = reports
    .map(({ provider: id, fetchedAt, metadata, limits, resetCredits }) => ({
      provider: id,
      name: provider(id).name,
      owner: ownerOf(metadata),
      fetchedAt,
      limits: limits.filter(isMeasured).map(toLimit).sort(byRankThenDuration).map(nameApart),
      freeResets: freeResetsOf(resetCredits),
    }))
    .filter(({ limits }) => limits.length > 0)
    .sort((a, b) => compare(a.name, b.name) || compare(a.owner, b.owner));
  const isShared = (id) => found.filter((account) => account.provider === id).length > 1;
  return found.map((account) => ({
    ...account,
    owner: isShared(account.provider) ? account.owner : undefined,
  }));
};

// Before first use, Codex reports a reset one full window after each reading, and Claude reports none.
const isUnstarted = ({ used, durationMs, resetsAt, resetLabel }, fetchedAt) =>
  used === 0 && durationMs > 0 && !resetLabel && (!resetsAt || resetsAt - fetchedAt > durationMs - MINUTE);

const settle = (limit, fetchedAt, now) => {
  if (isUnstarted(limit, fetchedAt)) return { ...limit, resetsAt: undefined, ready: true };
  if (limit.resetsAt <= now && !limit.resetLabel) {
    return { ...limit, used: 0, resetsAt: undefined, ready: true, resetAt: limit.resetsAt };
  }
  return limit;
};

export const current = (account, now) => ({
  ...account,
  limits: account.limits.map((limit) => settle(limit, account.fetchedAt, now)),
});

export const isLong = ({ tag, durationMs }) => durationMs >= DAY || tag === "mo";

export const slots = (limits) => {
  const byId = new Map();
  for (const limit of limits.filter(({ rank }) => rank === limits[0].rank)) {
    const known = byId.get(limit.id);
    if (!known || limit.used > known.used) byId.set(limit.id, limit);
  }
  return [...byId.values()].slice(0, 2);
};

export const elapsed = ({ durationMs, resetsAt, resetLabel }, now) => {
  if (!durationMs || !resetsAt || resetLabel) return null;
  return clamp(1 - (resetsAt - now) / durationMs);
};

export const band = (window, now) => {
  if (window.used >= 0.9) return "crit";
  if (window.used >= 0.75) return "warn";
  return window.used >= 0.5 && window.used > (elapsed(window, now) ?? 1) ? "warn" : "ok";
};

export const countdown = (ms) => {
  if (ms < MINUTE) return "<1m";
  const minutes = Math.floor(ms / MINUTE) % 60;
  const hours = Math.floor(ms / HOUR) % 24;
  const days = Math.floor(ms / DAY);
  if (days) return hours ? `${days}d${hours}h` : `${days}d`;
  if (hours) return minutes ? `${hours}h${minutes}m` : `${hours}h`;
  return `${minutes}m`;
};

const pad = (number) => String(number).padStart(2, "0");

const timeOf = (at) => {
  const date = new Date(at);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const dayOf = (at, now) => {
  const date = new Date(at);
  if (at - now < 7 * DAY) return `${WEEKDAYS[date.getDay()]} ${timeOf(at)}`;
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
};

export const clock = (at, now) => (at - now < DAY ? timeOf(at) : dayOf(at, now));

const fullDate = (at) => {
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${timeOf(at)}`;
};

export const isStale = ({ fetchedAt }, now) => now - fetchedAt > STALE_AFTER;

const percent = (share) => {
  if (share > 0 && share < 0.01) return "<1%";
  // 0.29 * 100 is 28.999999999999996, so a bare floor would show 28%.
  return `${Math.floor(share * 100 + 1e-9)}%`;
};

const timeLine = (verb, at, now, tone = "ok") => ({
  text: `${verb} in ${countdown(at - now)}`,
  date: fullDate(at),
  tone,
});

const resetLines = ({ resetsAt, resetLabel, ready, resetAt }, now) => {
  if (resetAt) return [{ text: `Reset ${countdown(now - resetAt)} ago`, date: fullDate(resetAt), tone: "ok" }];
  if (ready) return [{ text: "Starts when you use it", tone: "ok" }];
  return resetsAt ? [timeLine(resetLabel ? "Refills" : "Resets", resetsAt, now)] : [];
};

const perDayNote = (limit, now) => {
  const days = (limit.resetsAt - now) / DAY;
  if (!isLong(limit) || limit.resetLabel || limit.used === 1 || !(days >= 1)) return [];
  return [{ tone: "ok", text: `${percent((1 - limit.used) / days)} per day left` }];
};

const runOutNote = (limit, now) => {
  const tone = band(limit, now);
  const share = elapsed(limit, now);
  if (tone === "ok" || limit.used === 1 || share === null || limit.used <= share) return [];
  return [{ tone, text: "May run out early" }];
};

const limitBlock = (limit, now) => ({
  name: limit.name,
  amount: limit.resetAt ? "" : percent(limit.used),
  unit: limit.resetAt ? "No data yet" : "used",
  tone: band(limit, now),
  lines: resetLines(limit, now),
  notes: [...perDayNote(limit, now), ...runOutNote(limit, now)],
});

const freeResetBlocks = ({ count, expiries }, now) => {
  const ahead = expiries.filter((at) => at > now);
  const left = count - (expiries.length - ahead.length);
  if (left <= 0) return [];
  return [{
    name: left === 1 ? "Free reset" : "Free resets",
    amount: String(left),
    unit: "available",
    tone: "ok",
    lines: ahead.map((at) => timeLine("Expires", at, now, at - now < DAY ? "warn" : "ok")),
    notes: [],
  }];
};

const ageOf = ({ fetchedAt }, now) =>
  now - fetchedAt < MINUTE ? "Updated just now" : `Updated ${countdown(now - fetchedAt)} ago`;

export const details = (account, now) => ({
  provider: account.provider,
  title: account.name,
  owner: account.owner,
  age: ageOf(account, now),
  blocks: [
    ...account.limits.map((limit) => limitBlock(limit, now)),
    ...freeResetBlocks(account.freeResets, now),
  ],
});
