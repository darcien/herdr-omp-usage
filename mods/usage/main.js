import { View, div, image, svg } from "gpui-kit";
import { Popup, h_flex, v_flex } from "gpui-base";
import { checking, exec, layout, run, settings, theme } from "herdr";
import { accounts, band, current, elapsed, isLong, isStale, slots } from "./limits.js";
import { details, resetTime } from "./model.js";
import { TONES, popover } from "./popover.js";
import { provider } from "./providers.js";

const ROW_HEIGHT = 24;
const FRAME_HEIGHT = 11;
const PADDING = 8;
const FOLD_BELOW = 160;
const HOVER_DELAY = 500;
const FILL = { ok: "muted", ...TONES };

const percent = (share) => `${share * 100}%`;

function findBlock(node) {
  if (node?.content?.mod === "usage") return node;
  for (const child of node?.children ?? []) {
    const found = findBlock(child);
    if (found) return found;
  }
  return null;
}

function fit(count) {
  const px = count ? count * ROW_HEIGHT + FRAME_HEIGHT : 0;
  const block = findBlock(layout());
  if (block && block.size?.px !== px) run("layout.resize", { id: block.id, px });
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
  return shell(t, account, index, now).px(PADDING).gap(5)
    .children(slots(account.limits).flatMap((window) => cell(t, window, now, showClock)));
}

function rail(t, account, index, now) {
  return shell(t, account, index, now).justify_center().gap(4)
    .children(slots(account.limits).map((window) => railBar(t, window, now)));
}

export default class Usage extends View {
  init(_props, cx) {
    this.accounts = [];
    this.folded = false;
    this.open = false;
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
      if (this.accounts.length !== length) this.hide(cx);
      fit(this.accounts.length);
      cx.notify();
    });
  }

  point(index, cx) {
    if (index === this.pointed) return;
    this.pointed = index;
    this.opening?.cancel();
    if (this.open) cx.notify();
    else this.opening = cx.timer.after(HOVER_DELAY, (cx) => this.show(cx));
    this.refresh(cx);
  }

  show(cx) {
    this.open = true;
    cx.notify();
  }

  hide(cx) {
    this.opening?.cancel();
    this.pointed = undefined;
    this.open = false;
    cx.notify();
  }

  toggleClock(cx) {
    this.clock = !this.clock;
    localStorage.setItem("clock", String(this.clock));
    this.hide(cx);
  }

  resize(width, cx) {
    const folded = width < FOLD_BELOW;
    if (folded === this.folded) return;
    this.folded = folded;
    cx.notify();
  }

  details(t, account, now) {
    return div().pl(PADDING).pb(5).child(popover(t, icon(t, account.provider), details(account, now)));
  }

  render() {
    if (!this.accounts.length) return div();
    const t = theme();
    const now = Date.now();
    const shown = this.accounts.map((account) => current(account, now));
    // Rows have no gap, so leaving all of them is the only way to point at none.
    const rows = v_flex().id("usage-rows").on_hover((over, cx) => over || this.hide(cx))
      .children(shown.map((account, index) =>
        (this.folded ? rail(t, account, index, now) : row(t, account, index, now, this.clock))
          .on_mouse_move((_event, cx) => this.point(index, cx))));
    const frame = v_flex().id("usage").w_full().py(5).px(PADDING).border_t(1).border_color(t.border)
      .text_size(11.5).cursor_pointer().on_click((_event, cx) => this.toggleClock(cx))
      .on_size_change(({ width }, cx) => this.resize(width / settings().zoom, cx)).child(rows);
    return Popup.new("usage-popup", frame).anchor("bottom_left").w_full()
      .when(this.open, (el) => el.content(this.details(t, shown[this.pointed], now)));
  }
}
