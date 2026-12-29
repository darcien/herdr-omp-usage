# Repository Guidelines

`README.md` is for users. `RECIPE.md` has the exact design. The Herdr mod API is
in `~/.config/herdr-app/AGENTS.md` and the `.d.ts` files next to it.

## Workflow

- Edit only this repo. `mise run install` overwrites the copy in
  `~/.config/herdr-app`. It never changes a layout.
- After your last edit, run `mise run test` and `mise run check`.
- `herdr-app check` does not lay out the mod. If you change the UI, install it
  and look at the result with `herdr-app shot <file.png>`.
- If you edit the installed copy to test a state, run `mise run install` after.
- Crop a screenshot to the block, then run `oxipng -o max --strip all <file.png>`.
  `mise run check` fails if a PNG is larger than 100 KiB. For a full window, first
  run `magick <in.png> -strip -resize '1600x>' -colors 256 <out.png>`.

## Code

- Write clean, minimal, functional code. Add an abstraction only for a concrete
  need.
- Keep these files pure: no Herdr imports, and pass `now` as an argument. Each one
  uses only the ones before it. All logic that needs a test goes there.
  1. `providers.js`: the name and icon of each provider.
  2. `limits.js`: the omp report as accounts and limits, as numbers.
  3. `format.js`: the only place that turns a time or a share into text.
  4. `model.js`: what the row and the details show.
- `main.js` runs omp, sets the height and draws the rows. `popover.js` draws the
  details.
- Do not depend on the IDs of layout nodes. Measure the width with
  `on_size_change`.
- Comment only what the code cannot say, in one line.
- Test behavior that a user can see. Do not test layout or wiring.

## Interface

- Follow the Apple HIG, with a compact, terminal-like look.
- The row is for a glance. The popover has the full details and does not depend
  on the clock mode.
- Use colors from `theme()`. Yellow and red mean "act soon". Always say the same
  thing in the popover in words.
- Show a date or time only if the provider gives it. Do not predict when a quota
  runs out, because usage comes in bursts.
- If there is nothing to show, take no space.
- For a visible change, sketch some variations and agree on one before you
  write code.

## Writing

- Use plain Simplified Technical English: short sentences, one term per concept.
- State each fact in one file. Exact sizes and colors are only in `RECIPE.md`.
- Update `README.md` and `RECIPE.md` when what the user sees changes.
- `RECIPE.md` is the brief for the Herdr gallery. The Herdr guide sets its
  sections.

## Commits

- Use Conventional Commits: `type(scope): subject`. The scope is optional.
- Keep the subject under 72 characters. State the effect or the reason, not the
  files changed.
- Add a body only if the reason is not obvious. Keep it to 1-3 sentences.
- Do not add AI attribution, such as `Co-Authored-By`.
