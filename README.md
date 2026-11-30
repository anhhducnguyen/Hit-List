# Hit List

A tiny, local-first todo page built with [Sakuga VFX](https://github.com/finktheartist/sakuga-vfx). Add a task, tick it off, and the controls answer with springs, smoke, impact bursts and manga lettering. A painted Sakuga switch flips the whole page between light and dark.

No backend, no build step, no package install. Tasks stay in the browser with `localStorage`.

## Run it

From this folder:

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000/>.

You can also open `index.html` directly, but serving it over HTTP is recommended because some browsers restrict `localStorage` on `file://`.

## What it does

- Add a task with the Sakuga input and button, or press Enter.
- Tick a task with the Sakuga checkbox. The row strikes through and the progress bar moves.
- Filter with **All / Active / Done** tabs.
- Delete a single task, or clear all completed tasks.
- Watch the daily progress bar, toast messages and empty states.
- Tasks persist across reloads and sync across tabs through the `storage` event.
- Flip the **Dark mode** switch to change theme. The first visit follows the operating system; after that the choice is saved as `sakuga-theme` and synced across tabs.
- Long text is clamped to 160 characters, and task text is rendered with `textContent` to avoid HTML injection.
- If `localStorage` is unavailable, the page keeps working in memory and shows a warning.

## Files

```
index.html              page structure
styles.css              layout, paper/halftone styling, Sakuga colour overrides
app.js                  todo state, rendering, filtering and persistence
vendor/sakuga/*.js      the seven Sakuga controls, copied from the upstream repo
vendor/sakuga/LICENSE   MIT licence for the controls
```

The components are vendored rather than loaded from a CDN, so the page has no network dependency after it is served. `toggle.js` is about 500 KB because the 43 painted frames live inside it; the other controls are about 45 KB each.

## Component notes

- The first Sakuga file loaded creates the shared `window.SakugaFX` core. Later files reuse its single effects canvas and animation loop.
- `sakuga-tabs` only draws the tabs; `app.js` handles the filtering on its `change` event.
- `sakuga-progress` is driven with `el.set(done / total)` and reset when the list is empty. While there are no tasks it is detached from the page: a `display: none` progress element reports a zero-size box and would otherwise draw pebbles at the page corner. It is mounted again when the first task arrives.
- `sakuga-toggle` drives the theme. Setting its `checked` from code jumps to the end of the painted animation without playing it, which is what startup and cross-tab sync use. Its artwork keeps its own painted colours; the rest of the controls follow the `--sk-*` variables.
- `sakuga-checkbox` text lives in a slotted `<span>`, which allows the completed state to strike through the label.
- Effects are turned off automatically when the visitor prefers reduced motion.
- A small inline script in `index.html` applies the saved or system theme before the stylesheet loads to avoid a flash of the wrong background.

## Licence

The Sakuga VFX components are MIT licensed; see `vendor/sakuga/LICENSE`. The rest of this page is free to use and change.
