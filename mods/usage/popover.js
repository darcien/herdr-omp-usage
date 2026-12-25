import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, openOverlay, settings } from "herdr";

const WIDTH = 252;
const LINE = 18;
const PADDING = 8;
const BORDER = 1;
const NOTES_GAP = 4;
const DISTANCE = 5;
const HOVER_DELAY = 500;
export const TONES = { warn: "ansi3", crit: "ansi1" };

const heightOf = ({ rows, notes }) =>
  2 * (PADDING + BORDER) + LINE * (1 + rows.length + notes.length) + (notes.length ? NOTES_GAP : 0);

function line(name, [used, budget, reset]) {
  const cell = (width, text) => text.w(width).flex_none().text_right().whitespace_nowrap();
  return h_flex().h(LINE).gap(8).items_center()
    .child(name.flex_1().min_w(0).truncate())
    .children([cell(32, used), cell(50, budget), cell(56, reset)]);
}

export function popover(t, { title, columns, rows, notes }) {
  const text = (value, color) => div().text_color(color).child(value);
  return v_flex().w_full().px(10).py(PADDING).text_size(11.5)
    .child(line(text(title, t.foreground), columns.map((column) => text(column, t.dim))))
    .children(rows.map(({ name, tone, used, budget, reset }) =>
      line(text(name, t.muted), [text(used, t[TONES[tone]] ?? t.foreground), text(budget, t.muted), text(reset, t.muted)])))
    .when(notes.length > 0, (el) => el.child(v_flex().pt(NOTES_GAP)
      .children(notes.map((note) =>
        h_flex().h(LINE).items_center().child(text(note.text, t[TONES[note.tone]] ?? t.muted).truncate())))));
}

export class Popover {
  point(index, bounds, offset, cx, detail) {
    if (this.index === index) return;
    const delay = this.overlay ? 0 : HOVER_DELAY;
    this.close();
    this.index = index;
    this.opening = cx.timer.after(delay, () => this.open(bounds, offset, detail()));
  }

  open(bounds, offset, detail) {
    const { zoom } = settings();
    const y = bounds.y - (offset + DISTANCE + heightOf(detail)) * zoom;
    this.overlay = openOverlay({ mod: "usage", kind: "window", width: WIDTH, at: { x: bounds.x, y }, props: { detail } });
  }

  close(index = this.index) {
    if (index !== this.index) return;
    this.opening?.cancel();
    if (this.overlay) closeOverlay(this.overlay);
    this.index = this.opening = this.overlay = undefined;
  }
}
