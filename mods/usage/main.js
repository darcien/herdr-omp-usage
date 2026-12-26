import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, exec, layout, props, run, theme } from "herdr";
import { accounts, band, clock, countdown, current, details, elapsed, isLong, isStale, slots } from "./model.js";
import { NAME, Popover, TONES, popover } from "./popover.js";
import { provider } from "./providers.js";

const ROW_HEIGHT = 24;
const FRAME_TOP = 6;
const FRAME_BOTTOM = 5;
const RAIL_BELOW = 160;
const FILL = { ok: "muted", ...TONES };

const percent = (share) => `${share * 100}%`;

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

function fit(count) {
  const px = count ? count * ROW_HEIGHT + FRAME_TOP + FRAME_BOTTOM : 0;
  const node = findNode(layout(), NAME);
  if (node && node.size?.px !== px) run("layout.resize", { id: NAME, px });
}

function icon(t, id) {
  const { name, icon: path, tint } = provider(id);
  if (!path) return h_flex().size(14).flex_none().justify_center().text_color(t.muted).child(name[0]);
  return tint ? svg(path).size(14).flex_none().text_color(t.foreground) : image(path).size(14).flex_none();
}

function tick(t, at) {
  const mark = () => div().absolute().left(percent(at));
  return [
    mark().top(3).ml(-2.25).w(4.5).h(4).bg(t.chrome),
    mark().top(0).ml(-0.75).w(1.5).h(10).bg(t.foreground),
  ];
}

function bar(t, window, now) {
  const at = elapsed(window, now);
  const fill = div().h(4).w(percent(window.used)).rounded(2).bg(t[FILL[band(window, now)]]);
  return div().relative().flex_1().min_w(0).h(10)
    .child(div().absolute().left(0).right(0).top(3).h(4).rounded(2).overflow_hidden().bg(t.selected).child(fill))
    .when(at !== null && window.used < 1, (el) => el.children(tick(t, at)));
}

function resetTime({ resetsAt, ready }, now, showClock) {
  if (ready) return "ready";
  if (!resetsAt) return "";
  return showClock ? clock(resetsAt, now) : countdown(resetsAt - now);
}

function cell(t, window, now, showClock) {
  const label = (width) => div().w(width).flex_none().text_right().whitespace_nowrap().text_color(t.dim);
  return [
    label(18).child(window.tag),
    bar(t, window, now),
    label(showClock && isLong(window) ? 55 : 32)
      .when(window.used >= 1, (el) => el.text_color(t.ansi1))
      .child(resetTime(window, now, showClock)),
  ];
}

function railBar(t, window, now) {
  return div().relative().w(4).h(14).flex_none().rounded(2).overflow_hidden().bg(t.selected)
    .child(div().absolute().left(0).right(0).bottom(0).h(percent(window.used)).rounded(2)
      .bg(t[FILL[band(window, now)]]));
}

function shell(t, account, index, now) {
  return h_flex().id(`usage-${index}`).h(ROW_HEIGHT).flex_none().items_center().rounded(7)
    .hover((s) => s.bg(t.hover)).opacity(isStale(account, now) ? 0.45 : 1)
    .child(icon(t, account.provider));
}

function row(t, account, index, now, showClock) {
  return shell(t, account, index, now).px(8).gap(5)
    .children(slots(account.limits).flatMap((window) => cell(t, window, now, showClock)));
}

function rail(t, account, index, now) {
  return shell(t, account, index, now).justify_center().gap(4)
    .children(slots(account.limits).map((window) => railBar(t, window, now)));
}

export default class Usage extends View {
  init(_props, cx) {
    this.detail = props()?.detail;
    if (this.detail) return;
    this.accounts = [];
    this.popover = new Popover();
    this.clock = localStorage.getItem("clock") === "true";
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(60_000, (cx) => this.refresh(cx));
  }

  refresh(cx) {
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      const { length } = this.accounts;
      try {
        const { code, stdout } = await exec("omp", ["usage", "--json"]);
        if (code === 0) this.accounts = accounts(JSON.parse(stdout));
      } catch (error) {
        console.log(`usage: ${error}`);
      }
      this.refreshing = false;
      if (this.accounts.length !== length) this.popover.close();
      this.popover.refresh();
      fit(this.accounts.length);
      cx.notify();
    });
  }

  close() {
    this.popover?.close();
  }

  detailsOf(index) {
    const now = Date.now();
    return details(current(this.accounts[index], now), now);
  }

  point(index, { bounds }, cx) {
    if (this.popover.index === index) return;
    const offset = index * ROW_HEIGHT + FRAME_TOP;
    this.popover.point(index, bounds, offset, cx, () => this.detailsOf(index));
    this.refresh(cx);
  }

  toggleClock(cx) {
    this.popover.close();
    this.clock = !this.clock;
    localStorage.setItem("clock", String(this.clock));
    cx.notify();
  }

  render() {
    const t = theme();
    if (this.detail) return popover(t, icon(t, this.detail.provider), this.detail);
    if (!this.accounts.length) return div();
    const now = Date.now();
    const narrow = findNode(layout(), "sidebar")?.size?.px < RAIL_BELOW;
    return v_flex().id(NAME).size_full().py(5).px(8).border_t(1).border_color(t.border)
      .text_size(11.5).cursor_pointer().on_click((_event, cx) => this.toggleClock(cx))
      .children(this.accounts.map((account) => current(account, now)).map((account, index) =>
        (narrow ? rail(t, account, index, now) : row(t, account, index, now, this.clock))
          .on_mouse_move((event, cx) => this.point(index, event, cx))
          .on_hover((over) => over || this.popover.close(index))));
  }
}
