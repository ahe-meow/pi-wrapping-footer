/// <reference path="./pi-runtime.d.ts" />

/**
 * Runtime mouse/touch routing for the footer "hotzone".
 *
 * Why this exists: pi's TUI (TuiAltScreen) enables SGR mouse tracking
 * (DECSET 1000/1002/1003/1006) but consumes every mouse and wheel event
 * internally — text selection, scrollbar drag, URL clicks — before any
 * extension component can see it. So an extension cannot receive touch on
 * the footer through the documented API.
 *
 * What this module does: wraps `TuiAltScreen.prototype.handleViewportInput`
 * ONCE, at runtime. Events whose SGR coordinates land inside a registered
 * footer hotzone are routed to that zone (tap / wheel / drag) and consumed;
 * everything else falls through to pi's original viewport handling untouched.
 *
 * Reload safety: shared state lives on the prototype under a Symbol, so the
 * wrapper is created exactly once per process. After `/reload` a freshly
 * loaded extension module simply adds its zone to the same shared Set and the
 * original wrapper keeps routing — no double-wrapping.
 */

import { TuiAltScreen } from "@earendil-works/pi-tui";

/** Symbol key for shared patch state on TuiAltScreen.prototype. */
const PATCH_KEY = Symbol.for("pi-swipe-footer.patch");

/** A registered footer hotzone. */
export interface FooterZone {
	/** Current footer height in terminal rows (>= 1). */
	height(): number;
	/** Tap (press + release on the same cell) at column x of `cols` total. */
	onTap(x: number, cols: number): void;
	/** Wheel event over the footer. dir: -1 = up/prev, 1 = down/next. */
	onWheel(dir: -1 | 1): void;
	/** Horizontal drag delta while the pointer moves. Negative = moved left. */
	onSwipe(dx: number): void;
}

interface SgrEvent {
	button: number;
	x: number;
	y: number;
	release: boolean;
}

interface PatchState {
	orig: (this: unknown, data: string) => unknown;
	zones: Set<FooterZone>;
}

type PatchedProto = typeof TuiAltScreen.prototype & {
	[PATCH_KEY]?: PatchState;
};

const SGR_RE = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/;

function parseSgr(data: string): SgrEvent | undefined {
	const m = SGR_RE.exec(data);
	if (!m) return undefined;
	const button = m[1];
	const column = m[2];
	const row = m[3];
	if (!button || !column || !row) return undefined;
	return {
		button: Number.parseInt(button, 10),
		x: Number.parseInt(column, 10) - 1,
		y: Number.parseInt(row, 10) - 1,
		release: m[4] === "m",
	};
}

/** Drag-motion events carry the 32 bit in the SGR button field. */
const isMotion = (b: number): boolean => (b & 32) !== 0;
/** Wheel events carry the 64 bit. */
const isWheel = (b: number): boolean => (b & 64) !== 0;
/** Only primary-button interactions belong to this footer gesture handler. */
const isRoutableEvent = (ev: SgrEvent): boolean => isWheel(ev.button) || (ev.button & 3) === 0;

/** Per-zone drag/tap state machine state. */
interface DragState {
	px: number;
	py: number;
	accum: number;
	dragging: boolean;
	swipeTriggered: boolean;
}

const dragStates = new WeakMap<FooterZone, DragState>();

function activeZone(zones: Set<FooterZone>): FooterZone | undefined {
for (const zone of zones) {
const state = dragStates.get(zone);
if (state && state.px >= 0) return zone;
}
return undefined;
}

function hitZone(
zones: Set<FooterZone>,
y: number,
rows: number,
): FooterZone | undefined {
if (y < 0 || y >= rows || zones.size === 0) return undefined;
for (const zone of zones) {
const h = Math.max(1, Math.floor(zone.height()));
if (y >= rows - h) return zone;
}
return undefined;
}

function resetDragState(st: DragState): void {
	st.dragging = false;
	st.swipeTriggered = false;
	st.px = -1;
	st.py = -1;
	st.accum = 0;
}

function routeWheel(zone: FooterZone, button: number): void {
	const direction = button & 3;
	if (direction === 0) zone.onWheel(-1);
	else if (direction === 1) zone.onWheel(1);
	else if (direction === 2) zone.onSwipe(-8);
	else zone.onSwipe(8);
}

function routeRelease(
	zone: FooterZone,
	st: DragState,
	ev: SgrEvent,
	cols: number,
): void {
	if (
		!st.dragging &&
		st.px >= 0 &&
		Math.abs(ev.x - st.px) <= 1 &&
		Math.abs(ev.y - st.py) <= 1
	) {
		zone.onTap(ev.x, cols);
	}
	resetDragState(st);
}

function routeMotion(zone: FooterZone, st: DragState, ev: SgrEvent): void {
	if (st.px >= 0) {
		st.accum += ev.x - st.px;
		st.dragging = true;
		if (!st.swipeTriggered && Math.abs(st.accum) >= 4) {
			zone.onSwipe(st.accum);
			st.swipeTriggered = true;
			st.accum = 0;
		}
	}
	st.px = ev.x;
	st.py = ev.y;
}

function routePress(st: DragState, ev: SgrEvent, button: number): void {
	if ((button & 3) !== 0) return;
	st.px = ev.x;
	st.py = ev.y;
	st.dragging = false;
	st.swipeTriggered = false;
	st.accum = 0;
}

function route(zone: FooterZone, ev: SgrEvent, cols: number): void {
	const st = dragStates.get(zone) ?? {
		px: -1,
		py: -1,
		accum: 0,
		dragging: false,
		swipeTriggered: false,
	};
	const button = ev.button;

	if (isWheel(button)) routeWheel(zone, button);
	else if (ev.release) routeRelease(zone, st, ev, cols);
	else if (isMotion(button)) routeMotion(zone, st, ev);
	else routePress(st, ev, button);
	dragStates.set(zone, st);
}

type AltScreenInstance = {
	isOverlayFocused?: () => boolean;
	terminal?: { rows: number; columns: number };
};

/**
 * Ensure the TuiAltScreen prototype is patched. Idempotent; safe across
 * `/reload` because the shared state is stored on the prototype itself.
 */
export function ensurePatched(): void {
	const proto = TuiAltScreen.prototype as PatchedProto;
	if (proto[PATCH_KEY]) return;

	const original = proto.handleViewportInput;
	if (typeof original !== "function") {
		throw new Error(
			"pi-swipe-footer: TuiAltScreen viewport input is unavailable",
		);
	}
	const state: PatchState = {
		orig: original,
		zones: new Set(),
	};
	proto[PATCH_KEY] = state;

	proto.handleViewportInput = function (this: unknown, data: string): unknown {
		const tui = this as AltScreenInstance;
		// Never steal events while an overlay owns input (overlays receive raw
		// mouse sequences via their own handleInput path).
		const original = state.orig;
		if (tui.isOverlayFocused?.()) {
			return original.call(this, data);
		}
		const ev = parseSgr(data);
		if (ev && tui.terminal) {
			const rows = tui.terminal.rows;
			if (rows > 0) {
			const zoneAtCursor = hitZone(state.zones, ev.y, rows);
			const zone =
				zoneAtCursor ??
				(isMotion(ev.button) || ev.release ? activeZone(state.zones) : undefined);
			if (zone && isRoutableEvent(ev)) {
				route(zone, ev, tui.terminal.columns);
				return { consume: true };
			}
			}
		}
		return state.orig.call(this, data);
	};
}

/** Register a footer hotzone. Returns an unregister function. */
export function registerZone(zone: FooterZone): () => void {
	ensurePatched();
	const proto = TuiAltScreen.prototype as PatchedProto;
	const state = proto[PATCH_KEY];
	if (!state)
		throw new Error("pi-swipe-footer: patch state was not initialized");
	state.zones.add(zone);
	return () => {
		state.zones.delete(zone);
		dragStates.delete(zone);
	};
}
