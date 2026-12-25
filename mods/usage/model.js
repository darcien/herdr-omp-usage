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

const toWindow = ({ id, label, window = { id, label }, amount }) => {
  const durationMs = durationOf(window);
  return {
    id: window.id,
    tag: tagOf(window.id, durationMs),
    label: window.label,
    used: clamp(usedShare(amount)),
    durationMs,
    resetsAt: window.resetsAt,
    resetLabel: window.resetLabel,
  };
};

const windowsOf = (limits) => {
  const measured = limits.filter(isMeasured);
  const windowed = measured.filter(({ window }) => window);
  const accountWide = windowed.filter(({ scope }) => !scope.modelId && !scope.tier);
  const shown = [accountWide, windowed, measured].find((list) => list.length) ?? [];
  const byId = new Map();
  for (const window of shown.map(toWindow)) {
    const known = byId.get(window.id);
    if (!known || window.used > known.used) byId.set(window.id, window);
  }
  return [...byId.values()].sort((a, b) => compare(a.durationMs ?? Infinity, b.durationMs ?? Infinity));
};

const ownerOf = ({ email, orgName, credentialId } = {}) =>
  [email, orgName].filter(Boolean).join(", ") || `#${credentialId}`;

export const accounts = ({ reports }) => {
  const found = reports
    .map(({ provider: id, fetchedAt, metadata, limits }) => ({
      provider: id,
      name: provider(id).name,
      owner: ownerOf(metadata),
      fetchedAt,
      windows: windowsOf(limits),
    }))
    .filter(({ windows }) => windows.length > 0)
    .sort((a, b) => compare(a.name, b.name) || compare(a.owner, b.owner));
  const isShared = (id) => found.filter((account) => account.provider === id).length > 1;
  return found.map((account) => ({
    ...account,
    owner: isShared(account.provider) ? account.owner : undefined,
  }));
};

const expire = (window, now) =>
  window.resetsAt <= now && !window.resetLabel
    ? { ...window, used: 0, resetsAt: undefined, expired: true }
    : window;

export const current = (account, now) => ({
  ...account,
  windows: account.windows.map((window) => expire(window, now)),
});

export const isLong = ({ tag, durationMs }) => durationMs >= DAY || tag === "mo";

export const slots = (windows) => {
  const [first, second] = windows;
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

export const clock = (at, now) => {
  const date = new Date(at);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (at - now < DAY) return time;
  if (at - now < 7 * DAY) return `${WEEKDAYS[date.getDay()]} ${time}`;
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
};

export const isStale = ({ fetchedAt }, now) => now - fetchedAt > STALE_AFTER;

const percent = (share) => {
  // 0.29 * 100 is 28.999999999999996, so a bare floor would show 28%.
  return `${Math.floor(share * 100 + 1e-9)}%`;
};

const resetText = ({ resetsAt, resetLabel = "resets" }, now) => {
  if (!resetsAt) return "";
  return `, ${resetLabel} ${clock(resetsAt, now)} (in ${countdown(resetsAt - now)})`;
};

const progressText = ({ tag, durationMs }, elapsedMs) => {
  if (durationMs < 2 * DAY) return `${countdown(elapsedMs)} of ${tag}`;
  const days = Math.round(durationMs / DAY);
  return `day ${Math.min(days, Math.floor(elapsedMs / DAY) + 1)} of ${days}`;
};

const runOutText = (window, elapsedMs, now) => {
  if (window.used >= 1 || band(window, now) === "ok") return "";
  const lead = window.durationMs - elapsedMs / window.used;
  if (lead < MINUTE) return "";
  return `. Runs out about ${countdown(lead < HOUR ? lead : lead - (lead % HOUR))} before reset`;
};

const windowLines = (window, now) => {
  const name = window.tag || window.label;
  if (window.expired) return [`${name}: reset, waiting for new data`];
  const usage = `${name}: ${percent(window.used)} used${resetText(window, now)}`;
  const share = elapsed(window, now);
  if (share === null) return [usage];
  const elapsedMs = Math.round(share * window.durationMs);
  return [usage, `Now: ${progressText(window, elapsedMs)}${runOutText(window, elapsedMs, now)}`];
};

export const details = ({ name, owner, fetchedAt, windows }, now) =>
  [
    owner ? `${name} (${owner})` : name,
    ...windows.flatMap((window) => windowLines(window, now)),
    `Updated ${countdown(now - fetchedAt)} ago`,
  ].join("\n");
