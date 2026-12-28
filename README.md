# omp usage for Herdr

A sidebar block that shows how much of each AI subscription quota is used and when it resets.

![The usage block at the bottom left of the Herdr window](window.png)

It needs [omp](https://github.com/can1357/oh-my-pi) on your `PATH`, and shows the providers that you are signed in to there.

## Install

### With your agent

```text
Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/darcien/herdr-omp-usage
```

### By hand

1. In this repo, copy the mod folder:

   ```sh
   cp -R mods/usage ~/.config/herdr-app/mods/
   ```

2. If Herdr shows one of its own layouts, such as `main`, make a copy of it. Herdr replaces its own layouts at each start.

   ```sh
   herdr-app do layout.clone '{"name":"main","as":"my-layout"}'
   ```

   This command also switches to the copy. One copy is enough for all mods.

3. In `~/.config/herdr-app/layouts/my-layout.json`, or the layout that you use, add this block to the `children` of the sidebar column:

   ```json
   { "id": "usage", "type": "block", "size": { "px": 0 }, "content": { "mod": "usage" } }
   ```

   In a copy of `main`, the column is the node with the ID `sidebar`. A good place is before `sidebar-footer`. The mod sets its own height.

Do not use a symlink for the mod folder, because Herdr does not see changes inside it.

To update, copy the folder again, or run `mise run install`. To remove the mod, delete the block and the folder.

## Read the row

![Usage rows, with the details open for Codex](preview.png)

- Each row is one account, with its two shortest windows.
- The fill is the quota used. Yellow means act soon. Red means almost used up.
- The tick is now: the share of the window's time that has passed. If the fill is past the tick, the quota runs out before the reset at the current rate.
- The time on the right is when the window resets. Click the block to switch between time left and clock time.
- `ready` means that the window has not started, or that it reset and omp has no new data yet. New data can take about 6 minutes.
- A faded row has old data.
- A narrow sidebar shows only icons and fills.

## Details

Point at a row to see every limit of the account, also the limits for one model. The details show the exact share used, the date of the reset, and the free resets. For long windows, they also show how much you can use per day.

## Problems

If the block does not show, run `omp usage --json` in a terminal. The block takes no space if omp is not on the `PATH`, or if no provider reports a quota.

## Data

The mod runs `omp usage --json` every minute and when you point at a row. omp contacts the providers with its own logins, and keeps each answer for up to 5 minutes. The mod stores only your choice of time left or clock time.

## Develop

Run `mise run test` and `mise run check` after a change, and `mise run install` to copy the mod into Herdr. [AGENTS.md](AGENTS.md) has the rules for the code, and [RECIPE.md](RECIPE.md) has the exact design.
