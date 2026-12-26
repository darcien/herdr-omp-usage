# omp usage for Herdr

A compact block above the sidebar footer that shows how much of each AI subscription quota is used and when it resets.

> [!IMPORTANT]
> This mod works only with [omp](https://github.com/can1357/oh-my-pi). It shows the providers that you are signed in to in omp. Without omp, the block stays empty and shows no error.

![The usage block at the bottom left of the Herdr window](window.png)

## Read a row

![Usage rows, with the details open for Codex](preview.png)

- The fill is the quota used.
- The tick is now: the share of the window's time that has passed.
- The time on the right is when the window resets.
- A folded sidebar shows only the icons and fills.

If the fill is past the tick, the quota runs out before the reset at the current rate.

| Color | Quota used |
|---|---|
| Gray | Below 50%, or below 75% and not past the tick. |
| Yellow | From 50% when past the tick, or from 75%. |
| Red | From 90%. At 100%, the reset time is also red. |

## Use

| To | Do |
|---|---|
| Switch between time left and clock time | Click the block. |
| See the details | Point at a row. |

The title line shows the age of the data, such as `Updated 3m ago`. Below it, the details have one block for each limit, including limits for one model that the row hides. Each block shows:

- The exact share of the quota used.
- The time left until the reset, and its full date.
- For windows of a day or longer, how much you can use per day and still last until the reset.
- A warning if the quota may run out before the reset. It has no time, because usage comes in bursts.

Free resets have their own block, with the expiry of each one. An expiry is yellow on its last day.

A window shows `ready` instead of a time when its quota is full and its clock has not started. It starts when you use it. A window also shows `ready` just after a reset, until omp has new data. This can take about 6 minutes.

A faded row has data older than 15 minutes.

A provider without quota data has no row. With no rows, the block takes no space.

## Data

The mod runs `omp usage --json` every minute and when you point at a row, so `omp` must be on your `PATH`. omp contacts the providers with its own logins. It keeps each answer for up to 5 minutes, so the data can be older than the last run.

A row shows the two shortest windows. A single window fills the row. If a provider also reports limits for one model, the row shows only the account-wide ones.

## Install

### With the standard Herdr sidebar

```sh
mise run install
herdr-app do layout.switch --name usage
```

This copies the mod and builds a `usage` layout: your installed `main` layout with the block above the sidebar footer. It does not change `main`. To go back, run `herdr-app do layout.switch --name main`.

After a Herdr update, run the install again. It replaces the `usage` layout, but keeps the theme you picked for `main`.

### In your own layout

1. Copy the mod:

   ```sh
   cp -R mods/usage ~/.config/herdr-app/mods/
   ```

2. In `~/.config/herdr-app/layouts/<name>.json`, add this block to the `children` of your sidebar column:

   ```json
   { "id": "usage", "type": "block", "size": { "px": 0 }, "content": { "mod": "usage" } }
   ```

- Keep the ID `usage`. The mod uses it to set its own height, so `0` is only the start value.
- Put the block low in the sidebar, because the details open above it.
- The folded style works only if the ID of the sidebar column is `sidebar`.

Copy the mod folder. Do not symlink it, because Herdr does not see changes inside a symlinked mod folder.

## Test

```sh
mise run test
mise run check
```
