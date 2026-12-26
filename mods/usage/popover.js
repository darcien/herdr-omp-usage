import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, openOverlay, settings } from "herdr";

// The mod folder and its layout block must both have this name.
export const NAME = "usage";
const WIDTH = 252;
const LINE = 16;
const PADDING = 8;
const BORDER = 1;
const GAP = 8;
const DISTANCE = 5;
const HOVER_DELAY = 500;
export const TONES = { warn: "ansi3", crit: "ansi1" };

const linesIn = ({ lines, notes }) => 1 + lines.length + (notes.length ? 1 : 0);

const heightOf = ({ blocks }) =>
  blocks.reduce((height, block) => height + GAP + LINE * linesIn(block), 2 * (PADDING + BORDER) + LINE);

const line = () => h_flex().h(LINE).items_center().whitespace_nowrap();
const label = (color, value) => div().flex_1().min_w(0).truncate().text_color(color).child(value);
const text = (color, value) => div().flex_none().text_color(color).child(value);

function block(t, { name, amount, unit, tone, lines, notes }) {
  const color = (key, plain) => t[TONES[key]] ?? plain;
  return v_flex().pt(GAP)
    .child(line().gap(6)
      .children([label(t.foreground, name), text(color(tone, t.foreground), amount), text(t.muted, unit)]))
    .children(lines.map((entry) => line().gap(6)
      .child(label(color(entry.tone, t.muted), entry.text))
      .when(entry.date, (el) => el.child(text(t.muted, entry.date)))))
    .when(notes.length > 0, (el) => el.child(line().children(notes.flatMap((note, index) => [
      ...(index ? [text(t.muted, " · ")] : []),
      text(color(note.tone, t.muted), note.text),
    ]))));
}

export function popover(t, icon, { title, owner, age, blocks }) {
  return v_flex().w_full().px(10).py(PADDING).text_size(11.5)
    .child(line().gap(6)
      .children([icon, text(t.foreground, title).font_bold(), label(t.muted, owner ?? ""), text(t.muted, age)]))
    .children(blocks.map((entry) => block(t, entry)));
}

export class Popover {
  point(index, bounds, offset, cx, detail) {
    const delay = this.overlay ? 0 : HOVER_DELAY;
    this.close();
    this.index = index;
    this.open = () => this.show(bounds, offset, detail());
    this.opening = cx.timer.after(delay, this.open);
  }

  refresh() {
    if (this.overlay) this.open();
  }

  show(bounds, offset, detail) {
    const { zoom } = settings();
    const previous = this.overlay;
    const y = bounds.y - (offset + DISTANCE + heightOf(detail)) * zoom;
    this.overlay = openOverlay({ mod: NAME, kind: "window", width: WIDTH, at: { x: bounds.x, y }, props: { detail } });
    // An open overlay keeps its props, so new data needs a new overlay.
    if (previous) closeOverlay(previous);
  }

  close(index = this.index) {
    if (index !== this.index) return;
    this.opening?.cancel();
    if (this.overlay) closeOverlay(this.overlay);
    this.index = this.opening = this.overlay = undefined;
  }
}
