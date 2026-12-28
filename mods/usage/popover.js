import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";

export const TONES = { warn: "ansi3", crit: "ansi1" };
const WIDTH = 252;
const LINE = 16;
const GAP = 8;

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
  return v_flex().w(WIDTH).px(10).py(8).text_size(11.5)
    .bg(t.popover).border_1().border_color(t.border).rounded(7)
    .child(line().gap(6)
      .children([icon, text(t.foreground, title).font_bold(), label(t.muted, owner ?? ""), text(t.muted, age)]))
    .children(blocks.map((entry) => block(t, entry)));
}
