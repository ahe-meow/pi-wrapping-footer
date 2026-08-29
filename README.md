# Pi Swipe Footer

A Pi agent extension that makes the footer a touch-navigable set of three base pages plus one page per extension status.

Pi's fullscreen TUI already reports touch scrolling as terminal mouse/wheel input in Termux. This extension routes input that lands on the footer while leaving the conversation area's normal scrolling and text selection unchanged.

## What it shows

The footer cycles through three base pages plus one page per extension status. With no extension statuses, it keeps one placeholder extension page. On narrow screens, each page wraps into multiple footer rows instead of truncating content; the page indicator gets its own row when needed.

1. Active model, thinking level, and session name
2. Git branch and working directory
3. Input/output tokens, cost, and context usage
4+. One page per extension status from `ctx.ui.setStatus()`

## Controls

- Tap any footer row's left half: previous page
- Tap any footer row's right half: next page
- Scroll over the footer: previous/next page
- Drag left/right: page navigation in terminals that report mouse motion
- `Ctrl+Shift+Left` / `Ctrl+Shift+Right`: keyboard fallback
- `/swipe-footer`: toggle between paged and unpaged wrapped custom footer modes

The `/swipe-footer` command switches between paged navigation and an unpaged view. Both modes keep the custom footer installed and wrap complete content to the terminal width; unpaged mode hides the pager and touch hotzone.

## Install with Pi

Install the GitHub package through Pi:

```bash
pi install git:github.com/ahe-meow/pi-wrapping-footer
```

Then reload Pi:

```text
/reload
```

Update installed packages later with:

```bash
pi update --extensions
```

If npm reports a cache `ENOENT` error, keep the existing cache and use a fresh one for Pi:

```bash
mkdir -p ~/.cache/pi-npm
npm_config_cache="$HOME/.cache/pi-npm" pi install git:github.com/ahe-meow/pi-wrapping-footer
```

## Manual install

```bash
mkdir -p ~/.pi/agent/extensions
cp -R swipe-footer ~/.pi/agent/extensions/
```

Reload Pi:

```text
/reload
```

Or restart Pi.

## Termux

Termux commonly translates touch scrolling into wheel events, so scrolling over the footer flips pages. Tap input also works. Horizontal drag support depends on the terminal emulator reporting mouse-motion events; Termux may translate touch movement to scrolling instead.

In paged mode, all rendered footer rows are touchable. Unpaged mode has no touch hotzone. Conversation-area input keeps Pi's normal behavior, and focused overlays keep their input.

## Compatibility note

Pi currently consumes mouse events before extension components receive them. The extension therefore wraps the internal `TuiAltScreen` viewport handler at runtime. The patch is guarded with `Symbol.for()` and remains safe across `/reload`, but it may need adjustment if Pi changes that internal method.

## Layout

```text
pi
├── swipe-footer/
│   ├── index.ts          # Extension entry point and paged footer
│   ├── patch.ts          # SGR mouse/touch routing
│   ├── pi-runtime.d.ts   # Local editor-only type declarations
│   └── README.md         # Extension-specific notes
└── README.md             # Project documentation
```
