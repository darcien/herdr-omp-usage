# omp Usage

A compact block at the bottom of the sidebar that shows how much of each AI
subscription quota is used and when it resets. It has one row for each account
in [omp](https://github.com/can1357/oh-my-pi). Point at a row to see the
details. It needs omp. The preview uses sample data.

![omp Usage](preview.png)

## What you see

- **Block:** a 1px `border` line on top, 5px padding above and below, 8px at the
  sides, text 11.5. Its height is 24px for each row plus 11px. With no rows, its
  height is 0.
- **Row**, 24px, radius 7, `hover` background under the pointer: a 14px provider
  icon, then one or two windows. A single window fills the row.
- **Window**, from left to right:
  - The tag (`5h`, `7d`, `mo`), 18px, right-aligned, `dim`.
  - A 4px bar with a `selected` track. The fill is the share used.
  - The tick: a 1.5 × 10px `foreground` line at the share of the window's time
    that has passed. It has a 4.5px gap in `chrome` behind it.
  - The time until the reset (`2h42m`, `4d2h`), 32px, right-aligned, `dim`.
- **Fill color:** `ansi1` from 90%. `ansi3` from 75%, or from 50% if the fill is
  past the tick. Otherwise `muted`. At 100% there is no tick, and the reset time
  is `ansi1`.
- **Folded sidebar** (narrower than 160px): the icon and a 4 × 14px vertical bar
  for each window.
- **Details**, 252px wide, above the block: the icon, the provider name in bold
  and the age of the data on the right (`Updated 3m ago`, `muted`). Then one
  block for each limit. Lines are 16px, with 8px between blocks.
  - `7d` on the left, `72% used` on the right.
  - `Resets in 2d19h` on the left, `2026-12-28 19:20` on the right.
  - Only when they apply: `10% per day left` and `May run out early`.
  - Free resets have their own block: `1 available`, and one `Expires in` line
    for each. The line is `ansi3` on its last day.

## How it behaves

- Agent status has no effect on the block.
- The data refreshes every 60 seconds, and when the pointer reaches a row. Open
  details show the new data at once. Nothing is animated.
- A click on the block switches all rows between time left and clock time
  (`Mon 19:20`). The choice stays after a restart.
- The details open after the pointer is on a row for 500 ms. They close when the
  pointer leaves the row.
- A row shows the two shortest account-wide windows. The details also list the
  limits for one model.
- A window that has not started shows an empty bar without a tick, and `ready`
  instead of a time. The details say `0% used` and `Starts when you use it`.
- Just after a reset, the row also shows `ready`. Until omp has new data, the
  details say `No data yet` and `Reset 3m ago`, with the date.
- The details always show the age of the data: `Updated just now` in the first
  minute, then `Updated 3m ago`. Data older than 15 minutes also dims the row to
  45%.
- If one provider has several accounts, each has a row. The details show the
  owner.

## Built from

- One layout block in the sidebar column, above the footer:
  `{ "id": "usage", "type": "block", "size": { "px": 0 }, "content": { "mod": "usage" } }`.
- `mods/usage`, with `"place": "none"` and no `props` to set:
  - `main.js`: the view, the refresh and the block height.
  - `model.js`: the logic without Herdr calls, such as which windows to show,
    the colors, the times and the text of the details.
  - `popover.js`: the details, and when they open and close.
  - `providers.js`: the name and icon of each provider.
- From `herdr`: `exec`, `layout`, `run`, `theme`, `settings`, `props`,
  `checking`, `openOverlay`, `closeOverlay`. The command `layout.resize` sets the
  height.
- The details are the same mod in an overlay (`kind: "window"`), with the content
  in `props.detail`.
- One program: `omp usage --json`. The mod reads `reports[]`: `provider`,
  `fetchedAt`, `metadata`, `limits[]` (`label`, `scope`, `window`, `amount`,
  `status`) and `resetCredits`.
- Provider icons come from Herdr's `icons/`. The mod has no art of its own.

## Watch out

- **It runs a program that uses the network.** omp contacts the providers with
  its own logins. The mod does not read the logins.
- **Without omp, there is no error on screen.** The block stays empty and writes
  one line to the log. `omp` must be on the `PATH`.
- **To rename the mod,** change `NAME` in `popover.js`. Use the same name for the
  folder, and for the `id` and `mod` of the layout block.
- **An unused window looks different for each provider.** Codex reports a reset one
  full window after each reading, so it never gets closer. Claude reports no
  reset.
- **Put the block low in the sidebar.** The details open above it.
- The folded style needs a sidebar column with the ID `sidebar`.
- Herdr's `tooltip` takes only plain text. This is why the details are an overlay.
- An open overlay keeps its first `props`. To show new data, open a new overlay,
  then close the old one.
- An overlay's `at` is in window pixels, but its `width` is multiplied by the
  zoom. Multiply your own offsets by `settings().zoom`.
- Do not show a time for when a quota runs out. Usage comes in bursts, so the
  estimate is often wrong.
- `install.sh` is only for the standard sidebar. It builds a new `usage` layout
  from the installed `main` layout and replaces an older `usage` layout.

## Done when

- `herdr-app check mods/usage` passes.
- The block has one row for each account that has limits in `omp usage --json`.
- The fills match the `amount` values in that output.
- A click changes `2h42m` to a clock time, and another click changes it back.
- Pointing at a row opens the details above the block. Moving away closes them.
- In a sidebar narrower than 160px, only icons and vertical bars show.
- If `omp` is not on the `PATH`, the block takes no space.
