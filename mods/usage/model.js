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
  expiresAt: Math.min(
    ...credits
      .filter(({ status, expiresAt }) => status === "available" && expiresAt)
      .map(({ expiresAt }) => Date.parse(expiresAt)),
  ),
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

const expire = (limit, now) =>
  limit.resetsAt <= now && !limit.resetLabel
    ? { ...limit, used: 0, resetsAt: undefined, expired: true }
    : limit;

export const current = (account, now) => ({
  ...account,
  limits: account.limits.map((limit) => expire(limit, now)),
});

export const isLong = ({ tag, durationMs }) => durationMs >= DAY || tag === "mo";

export const slots = (limits) => {
  const byId = new Map();
  for (const limit of limits.filter(({ rank }) => rank === limits[0].rank)) {
    const known = byId.get(limit.id);
    if (!known || limit.used > known.used) byId.set(limit.id, limit);
  }
  const [first, second] = byId.values();
  return first && !second && isLong(first) ? [undefined, first] : [first, second];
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

const isSameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

const moment = (at, now) => (isSameDay(at, now) ? timeOf(at) : dayOf(at, now));

export const isStale = ({ fetchedAt }, now) => now - fetchedAt > STALE_AFTER;

const percent = (share) => {
  if (share > 0 && share < 0.01) return "<1%";
  // 0.29 * 100 is 28.999999999999996, so a bare floor would show 28%.
  return `${Math.floor(share * 100 + 1e-9)}%`;
};

const budget = (limit, now) => {
  if (!limit.resetsAt || limit.resetLabel) return "";
  const [unit, name] = isLong(limit) ? [DAY, "day"] : [HOUR, "h"];
  return `${percent((1 - limit.used) / Math.max(1, (limit.resetsAt - now) / unit))}/${name}`;
};

const resetOf = ({ resetsAt, expired }, now, showClock) => {
  if (expired) return "…";
  if (!resetsAt) return "";
  return showClock ? countdown(resetsAt - now) : moment(resetsAt, now);
};

const toRow = (limit, now, showClock) => ({
  name: limit.name,
  tone: band(limit, now),
  used: limit.expired ? "…" : percent(limit.used),
  budget: budget(limit, now),
  reset: resetOf(limit, now, showClock),
});

const runOutNote = (limit, now) => {
  const tone = band(limit, now);
  const share = elapsed(limit, now);
  if (tone === "ok" || limit.used === 1 || share === null) return [];
  const at = now + (share * limit.durationMs * (1 - limit.used)) / limit.used;
  if (at >= limit.resetsAt) return [];
  const rounded = isLong(limit) ? Math.max(now, at - (at % HOUR)) : at;
  return [{ tone, text: `${limit.name} runs out about ${moment(rounded, now)}` }];
};

const freeResetNote = ({ count, expiresAt }, now) => {
  if (!count || expiresAt <= now) return [];
  const label = count === 1 ? "1 free reset" : `${count} free resets`;
  if (expiresAt === Infinity) return [{ tone: "ok", text: label }];
  return [{
    tone: expiresAt - now < DAY ? "warn" : "ok",
    text: `${label}, ${count === 1 ? "expires" : "next expires"} ${moment(expiresAt, now)}`,
  }];
};

const ageNote = (account, now) => {
  if (account.limits.some(({ expired }) => expired)) return [{ tone: "ok", text: "Waiting for new data" }];
  return isStale(account, now) ? [{ tone: "ok", text: `Updated ${countdown(now - account.fetchedAt)} ago` }] : [];
};

export const details = (account, now, showClock) => ({
  title: account.name,
  columns: ["Used", "Budget", showClock ? "Resets in" : "Resets"],
  rows: account.limits.map((limit) => toRow(limit, now, showClock)),
  notes: [
    ...(account.owner ? [{ tone: "ok", text: account.owner }] : []),
    ...account.limits.flatMap((limit) => runOutNote(limit, now)),
    ...freeResetNote(account.freeResets, now),
    ...ageNote(account, now),
  ],
});
