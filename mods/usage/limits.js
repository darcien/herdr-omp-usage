import { provider } from "./providers.js";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const UNITS = { h: HOUR, d: DAY, w: 7 * DAY };
const STALE_AFTER = 15 * MINUTE;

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

export const isStale = ({ fetchedAt }, now) => now - fetchedAt > STALE_AFTER;
