# omp usage for Herdr

A compact block above the sidebar footer that shows how much of each AI subscription quota is used and when it resets.

> [!IMPORTANT]
> This mod works only with [omp](https://github.com/can1357/oh-my-pi). It shows the providers that you are signed in to in omp. Without omp, the block stays empty and shows no error.

![The usage block at the bottom left of the Herdr window](preview.png)

## Read a row

![Usage rows, with the details open for Codex](details.png)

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

The details have one block for each limit, including limits for one model that the row hides. Each block shows:

- The exact share of the quota used.
- The time left until the reset, and its full date.
- For windows of a day or longer, how much you can use per day and still last until the reset.
- A warning if the quota may run out before the reset. It has no time, because usage comes in bursts.

Free resets have their own block, with the expiry of each one. An expiry is yellow on its last day.

After a reset, the bar is empty and the time is `…` until omp has new data. This can take about 6 minutes.

A faded row has data older than 15 minutes.

A provider without quota data has no row. With no rows, the block takes no space.

## Data

The mod runs `omp usage --json` every minute, so `omp` must be on your `PATH`. omp contacts the providers with its own logins.

A row shows the two shortest windows. A single window fills the row. If a provider also reports limits for one model, the row shows only the account-wide ones.

## Install

```sh
mise run install
herdr-app do layout.switch --name usage
```

To go back, run `herdr-app do layout.switch --name main`.

`install.sh` copies the mod. Do not symlink it, because Herdr does not see changes inside a symlinked mod folder.

The script also builds the `usage` layout from the installed `main` layout with `layout.jq`. After a Herdr update, run it again. The new layout keeps the theme you picked for `main`.

## Test

```sh
mise run test
mise run check
```
