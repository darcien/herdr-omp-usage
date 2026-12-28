import { age, clock, countdown, fullDate, percent } from "./format.js";
import { DAY, band, elapsed, isLong } from "./limits.js";

export const resetTime = ({ resetsAt, ready }, now, showClock) => {
  if (ready) return "ready";
  if (!resetsAt) return "";
  return showClock ? clock(resetsAt, now) : countdown(resetsAt - now);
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

export const details = (account, now) => ({
  title: account.name,
  owner: account.owner,
  age: `Updated ${age(now - account.fetchedAt)}`,
  blocks: [
    ...account.limits.map((limit) => limitBlock(limit, now)),
    ...freeResetBlocks(account.freeResets, now),
  ],
});
