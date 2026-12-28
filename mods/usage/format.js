import { DAY, HOUR, MINUTE } from "./limits.js";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

export const fullDate = (at) => {
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${timeOf(at)}`;
};

export const percent = (share) => {
  if (share > 0 && share < 0.01) return "<1%";
  // 0.29 * 100 is 28.999999999999996, so a bare floor would show 28%.
  return `${Math.floor(share * 100 + 1e-9)}%`;
};

export const age = (ms) => (ms < MINUTE ? "just now" : `${countdown(ms)} ago`);
