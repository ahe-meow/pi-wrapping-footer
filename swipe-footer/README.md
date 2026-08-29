# Swipe Footer for Pi

A narrow terminal no longer loses the end of a page. In paged mode, each page wraps into multiple footer rows, the page indicator moves to its own row when the content needs wrapping, and the footer hotzone expands with the rendered height.

## Pages

The footer has three base pages plus one page per extension status. With no statuses, it keeps one placeholder extension page.

1. Model, thinking level, session name
2. Git branch and working directory
3. Input/output tokens, cost, context usage
4+. One page per `setStatus()` entry

## Controls

- Tap any footer row's left half: previous page
- Tap any footer row's right half: next page
- Scroll over the footer: previous/next page
- Drag left/right: page navigation in terminals that emit mouse-motion events
- `Ctrl+Shift+Left` / `Ctrl+Shift+Right`: keyboard fallback
- `/swipe-footer`: toggle between paged and unpaged wrapped custom footer modes

The `/swipe-footer` command switches between paged navigation and an unpaged view. Both modes keep the custom footer installed and wrap complete content to the terminal width; unpaged mode hides the pager and touch hotzone.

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

## Narrow screens

Pages wrap into multiple footer rows instead of truncating content. The page indicator gets its own row when needed, and each extension status is shown on its own page. In paged mode, the touch hotzone follows the expanded footer height; unpaged mode has no touch hotzone.

## Termux behavior

Pi's fullscreen TUI enables SGR mouse reporting. In Termux, touch scrolling is reported as wheel input, so scrolling over the footer flips pages. Tap input also works. Horizontal drag motion depends on the terminal emulator; desktop terminals that report mouse motion support it, while Termux may translate touch movement to scrolling instead.

In paged mode, all rendered footer rows are touchable. Unpaged mode has no touch hotzone. Mouse input in the conversation area remains Pi's normal selection and scrolling behavior. Focused overlays keep their input.

## Compatibility

The touch path wraps the internal `TuiAltScreen` viewport handler because Pi currently consumes mouse events before extension components receive them. The patch is guarded with `Symbol.for()` and is safe across `/reload`; it may need adjustment if Pi changes that internal method.
