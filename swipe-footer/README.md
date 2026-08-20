# Swipe Footer for Pi

A Pi extension that turns the footer into a four-page status bar.

## Pages

1. Model, thinking level, session name
2. Git branch and working directory
3. Input/output tokens, cost, context usage
4. `setStatus()` entries and available providers

## Controls

- Tap the left half of the footer: previous page
- Tap the right half: next page
- Scroll over the footer: previous/next page
- Drag left/right: page navigation in terminals that emit mouse-motion events
- `Ctrl+Shift+Left` / `Ctrl+Shift+Right`: keyboard fallback
- `/swipe-footer`: toggle the custom footer

The page indicator (`◀ 1/4 ▶`) is always visible.

## Install with Pi

Install this repository as a Pi package:

```bash
pi install git:github.com/ahe-meow/pi-wrapping-footer
```

Then run `/reload` or restart Pi. Update it later with:

```bash
pi update --extensions
```

If npm reports a cache `ENOENT` error, use a fresh cache:

```bash
mkdir -p ~/.cache/pi-npm
npm_config_cache="$HOME/.cache/pi-npm" pi install git:github.com/ahe-meow/pi-wrapping-footer
```

## Manual install

Global installation:

```bash
cp -R swipe-footer ~/.pi/agent/extensions/
```

Then restart Pi or run:

```text
/reload
```

## Termux behavior

Pi's fullscreen TUI enables SGR mouse reporting. In Termux, touch scrolling is reported as wheel input, so scrolling over the footer flips pages. Tap input also works. Horizontal drag motion depends on the terminal emulator; desktop terminals that report mouse motion support it, while Termux may translate touch movement to scrolling instead.

The extension only intercepts mouse events on the final footer row. Mouse input in the conversation area remains Pi's normal selection and scrolling behavior. Focused overlays keep their input.

## Compatibility

The touch path wraps the internal `TuiAltScreen` viewport handler because Pi currently consumes mouse events before extension components receive them. The patch is guarded with `Symbol.for()` and is safe across `/reload`; it may need adjustment if Pi changes that internal method.
