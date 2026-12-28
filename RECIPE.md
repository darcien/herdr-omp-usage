# omp Usage

A compact sidebar block that shows how much of each AI subscription quota is
used and when it resets. It has one row for each account in
[omp](https://github.com/can1357/oh-my-pi). Point at a row to see the details.
The preview uses sample data.

![omp Usage](preview.png)

## What you see

- Block: a 1px `border` line on top, 5px padding above and below, 8px at the
  sides, text 11.5. Its height is 24px for each row plus 11px.
- Row, 24px, radius 7, `hover` background under the pointer: a 14px provider
  icon, then one or two windows. A single window fills the row.
- Window, from left to right:
  - The tag (`5h`, `7d`, `mo`), 18px, right-aligned, `dim`.
  - A 4px bar with a `selected` track. The fill is the share used.
  - The tick: a 1.5 × 10px `foreground` line at the share of the window's time
    that has passed. It has a 4.5px gap in `chrome` behind it.
  - The time until the reset (`2h42m`, `4d2h`), 32px, right-aligned, `dim`. It is
    55px for the clock time of a window of a day or longer.
- Fill color: `ansi1` from 90%. `ansi3` from 75%, or from 50% if the fill is
  past the tick. Otherwise `muted`. At 100% there is no tick, and the reset time
  is `ansi1`.
- Folded, when the block is narrower than 160px: the icon and a 4 × 14px vertical
  bar for each window.
- Details, 252px wide, 5px above the block, left edge aligned with the rows:
  `popover` background, 1px `border`, radius 7, padding 10 × 8px. Lines are 16px,
  with 8px between blocks.
  - First line: the icon, the provider name in bold, and the age of the data on
    the right (`Updated 3m ago`, `muted`).
  - One block for each limit: `7d` and `72% used`, then `Resets in 2d19h` and
    `2026-12-28 19:20`.
  - Only when they apply: `10% per day left` and `May run out early`.
  - Free resets: `1 available`, and one `Expires in` line for each. The line is
    `ansi3` on its last day.

## How it behaves

- Agent status has no effect on the block. Nothing is animated.
- The data refreshes every 60 seconds, and when the pointer reaches a row. Open
  details show the new data at once.
- A click on the block switches all rows between time left and clock time
  (`Mon 19:20`), and closes the details. The choice stays after a restart.
- The details open after the pointer is on a row for 500 ms. If they are open,
  they change to another row at once. They close when the pointer leaves the rows.
- A row shows the two shortest account-wide windows. The details also list the
  limits for one model.
- A window that has not started shows an empty bar without a tick, and `ready`
  instead of a time. The details say `0% used` and `Starts when you use it`.
- Just after a reset, the row also shows `ready`. Until omp has new data, the
  details say `No data yet` and `Reset 3m ago`, with the date.
- `10% per day left` is only for windows of a day or longer, until their last day.
- The age is `Updated just now` in the first minute. Data older than 15 minutes
  dims the row to 45%.
- If one provider has several accounts, the details show the owner.
- With no rows, the height is 0.

## Built from

- One layout block in a sidebar column:
  `{ "id": "usage", "type": "block", "size": { "px": 0 }, "content": { "mod": "usage" } }`.
- `mods/usage`, with `"place": "none"` and no `props`:
  - `providers.js`: the name and icon of each provider.
  - `limits.js`: the omp report as accounts and limits.
  - `format.js`: times and shares as text.
  - `model.js`: the reset time in the row, and the text of the details.
  - `popover.js`: draws the details.
  - `main.js`: draws the rows, refreshes the data and sets the height.
- From `herdr`: `checking`, `exec`, `layout`, `run`, `settings`, `theme`. The
  command `layout.resize` sets the height.
- From `gpui-base`: a `Popup` around the block holds the details.
- One program: `omp usage --json`. The mod reads `reports[]`: `provider`,
  `fetchedAt`, `metadata`, `limits[]` (`label`, `scope`, `window`, `amount`,
  `status`) and `resetCredits`.
- Provider icons come from Herdr's `icons/`. The mod has no art of its own.

## Watch out

- omp uses the network with its own logins. The mod does not read the logins.
- Without omp on the `PATH`, the block stays empty.
- The mod finds its block by `content.mod`, and the block needs an `id` for
  `layout.resize`. If you rename the folder, change `"usage"` in `findBlock`.
- `on_size_change` gives window pixels. Divide them by `settings().zoom`.
- Give the `Popup` and the block inside it the full width, but no percentage
  height. The rows set the height.
- Close the details when the pointer leaves the group of rows, not one row. The
  order of the leave and enter events is then not important.
- Put the block low in the sidebar, because the details open above it.
- Before first use, Codex reports a reset one full window after each reading, so
  it never gets closer. Claude reports no reset.
- Do not show a time for when a quota runs out. Usage comes in bursts, so the
  estimate is often wrong.

## Done when

- `herdr-app check mods/usage` passes.
- The block has one row for each account that has limits in `omp usage --json`,
  and the fills match the `amount` values.
- A click changes `2h42m` to a clock time, and another click changes it back.
- Pointing at a row opens the details above the block. Moving away closes them.
- In a sidebar narrower than 160px, only icons and vertical bars show.
- If `omp` is not on the `PATH`, the block takes no space.
