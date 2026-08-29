/// <reference path="./pi-runtime.d.ts" />

/**
 * Paged footer with touch/swipe navigation.
 *
 * Replaces pi's footer with three base pages plus one page per extension
 * status. Flip pages to browse more info than fits on one line:
 *
 *   1. model · thinking level · session
 *   2. git branch · cwd
 *   3. tokens ↑/↓ · cost · context usage
 *   4+. one extension status per page
 *
 * Interactions:
 *   - Touch/mouse (TUI fullscreen mode, terminals with SGR mouse — Termux yes):
 *       · tap left half of footer  → previous page
 *       · tap right half of footer → next page
 *       · two-finger scroll over the footer → flip pages (Termux wheel)
 *       · drag left/right over the footer → flip pages (desktop terminals)
 *   - Keyboard: Ctrl+Shift+← / Ctrl+Shift+→
 * Command: /swipe-footer toggles paged/unpaged rendering
 *
 * Touch requires the runtime patch in ./patch.ts (pi's TUI otherwise consumes
 * all mouse events for selection/scrollbar). Keyboard + pages work everywhere.
 */

import type { AssistantMessage } from "@earendil-works/pi-ai";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import type { Theme, TUI } from "@earendil-works/pi-tui";
import { visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { registerZone, type FooterZone } from "./patch.ts";

/** Session-bound data refreshed on events / each render. */
interface FooterState {
	modelLabel: string;
	thinking: string;
	sessionName: string;
	mode: string;
	branch: string | null;
	cwd: string;
	statuses: Array<[string, string]>;
}

const EMPTY_STATE: FooterState = {
	modelLabel: "no-model",
	thinking: "?",
	sessionName: "",
	mode: "",
	branch: null,
	cwd: "",
	statuses: [],
};

const fmt = (n: number): string =>
	n < 1000 ? `${n}` : `${(n / 1000).toFixed(1)}k`;

const TERMINAL_SEQUENCE_RE =
	/\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b\[[0-?]*[ -/]*[@-~]/g;

function safeText(value: string): string {
	return value
		.replace(TERMINAL_SEQUENCE_RE, "")
		.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
}

function shortCwd(cwd: string): string {
	const cleanCwd = safeText(cwd);
	const home = safeText(process.env.HOME ?? "");
	const out =
		home && cleanCwd.startsWith(home)
			? `~${cleanCwd.slice(home.length)}`
			: cleanCwd;
	return out || "~";
}

export default function (pi: ExtensionAPI): void {
	let paged = true;
	let ctx: ExtensionContext | undefined;
	let tui: TUI | undefined;
	let theme: Theme | undefined;
	let page = 0;
	let unregisterZone: (() => void) | undefined;
	let updateInteraction: (() => void) | undefined;

	const wrapFooterText = (text: string, width: number): string[] =>
		wrapTextWithAnsi(text, width);

	// Token stats cache, invalidated when the session leaf moves.
	let tokenLeaf = "";
	let tokens = { input: 0, output: 0, cost: 0 };

	const state: FooterState = { ...EMPTY_STATE };
	const pageCount = (): number => 3 + Math.max(1, state.statuses.length);

	const navigate = (delta: number): void => {
		if (!paged) return;
		const totalPages = pageCount();
		page = (page + delta + totalPages) % totalPages;
		tui?.requestRender();
	};

	/** Sum assistant usage from the session branch. */
	const computeTokens = (): { input: number; output: number; cost: number } => {
		const sm = ctx?.sessionManager;
		if (!sm) return { input: 0, output: 0, cost: 0 };
		const leaf = sm.getLeafId() ?? "";
		if (leaf === tokenLeaf) return tokens;
		let input = 0;
		let output = 0;
		let cost = 0;
		for (const e of sm.getBranch()) {
			if (e.type === "message" && e.message.role === "assistant") {
				const m = e.message as AssistantMessage;
				input += m.usage.input;
				output += m.usage.output;
				cost += m.usage.cost.total;
			}
		}
		tokens = { input, output, cost };
		tokenLeaf = leaf;
		return tokens;
	};

	const pageContent = (idx: number): string => {
		const t = theme;
		if (!t) return "";
		switch (idx) {
			case 0:
				return (
					t.fg("accent", "model ") +
					t.fg("text", safeText(state.modelLabel)) +
					t.fg("muted", ` · thinking ${safeText(state.thinking)}`) +
					(state.sessionName
						? t.fg("muted", ` · session ${safeText(state.sessionName)}`)
						: "") +
					t.fg("dim", ` · ${safeText(state.mode)}`)
				);
			case 1:
				return (
					(state.branch
						? t.fg("success", `git: ${safeText(state.branch)}`)
						: t.fg("muted", "git: —")) + t.fg("dim", ` · ${shortCwd(state.cwd)}`)
				);
			case 2: {
				const tok = computeTokens();
				const pct = ctx?.getContextUsage()?.percent ?? null;
				const pctStr = pct == null ? "" : ` · ctx ${pct.toFixed(1)}%`;
				return (
					t.fg("muted", `↑${fmt(tok.input)} ↓${fmt(tok.output)}`) +
					t.fg("dim", ` · $${tok.cost.toFixed(3)}`) +
					(pct != null && pct > 80 ? t.fg("warning", pctStr) : t.fg("muted", pctStr))
				);
			}
			default: {
				const status = state.statuses[idx - 3];
				const base = status
					? `${safeText(status[0])}: ${safeText(status[1])}`
					: t.fg("dim", "no extension statuses");
				return base;
			}
		}
	};

	/** Refresh cheap session data on every render. */
	const refreshState = (footerData: {
		getGitBranch(): string | null;
		getExtensionStatuses(): ReadonlyMap<string, string>;
	}): void => {
		state.branch = footerData.getGitBranch();
		state.statuses = [...footerData.getExtensionStatuses().entries()];
	};

	const installFooter = (): void => {
		const c = ctx;
		if (!c || c.mode !== "tui") return;
		c.ui.setFooter((t, th, footerData) => {
			tui = t;
			theme = th;
			state.cwd = c.cwd;
			state.sessionName = safeText(c.sessionManager.getSessionName() ?? "");
			state.mode = safeText(c.mode);
			state.thinking = safeText(c.thinkingLevel);
			state.modelLabel = c.model
				? `${safeText(c.model.provider)}/${safeText(c.model.id)}`
				: "no-model";

			const renderLines = (width: number): string[] => {
				if (!theme) return [""];
				refreshState(footerData);
				const totalPages = pageCount();
				page = Math.min(page, totalPages - 1);
				const safeWidth = Math.max(1, width);
				const contentLines = paged
					? wrapFooterText(pageContent(page), safeWidth)
					: Array.from({ length: totalPages }, (_, idx) =>
							wrapFooterText(pageContent(idx), safeWidth),
						).flat();
				if (!paged) return contentLines;
				const pager = theme.fg("accent", `◀ ${page + 1}/${totalPages} ▶`);
				const pagerWidth = visibleWidth(pager);
				const firstContentLine = contentLines[0] ?? "";
				const combinedWidth = visibleWidth(firstContentLine) + pagerWidth + 1;
				return contentLines.length === 1 && combinedWidth <= safeWidth
					? [firstContentLine + " ".repeat(safeWidth - combinedWidth) + " " + pager]
					: [...contentLines, ...wrapFooterText(pager, safeWidth)];
			};

			const zone: FooterZone = {
				height: () => renderLines(t.terminal.columns).length,
				onTap: (x, cols) => navigate(x < cols / 2 ? -1 : 1),
				onWheel: (dir) => navigate(dir),
				onSwipe: (dx) => navigate(dx < 0 ? 1 : -1),
			};
			let activeZone: FooterZone | undefined;
			updateInteraction = () => {
				if (paged && !activeZone) {
					activeZone = zone;
					unregisterZone = registerZone(zone);
				} else if (!paged && activeZone) {
					unregisterZone?.();
					unregisterZone = undefined;
					activeZone = undefined;
				}
			};
			updateInteraction();
			const unsubBranch = footerData.onBranchChange(() => t.requestRender());

			return {
				dispose: () => {
					unsubBranch();
					unregisterZone?.();
					unregisterZone = undefined;
					tui = undefined;
					theme = undefined;
					updateInteraction = undefined;
				},
				invalidate: () => {},
				render: renderLines,
			};
		});
	};

	pi.on("session_start", (_event, c) => {
		ctx = c;
		page = 0;
		installFooter();
	});

	pi.on("session_shutdown", () => {
		ctx?.ui.setFooter(undefined);
		ctx = undefined;
	});

	pi.on("model_select", (event) => {
		state.modelLabel = event.model
			? `${safeText(event.model.provider)}/${safeText(event.model.id)}`
			: "no-model";
		tui?.requestRender();
	});

	pi.on("thinking_level_select", (event) => {
		state.thinking = safeText(event.level);
		tui?.requestRender();
	});

	pi.on("agent_settled", () => {
		tokenLeaf = ""; // force token recompute on next render
		tui?.requestRender();
	});

	pi.registerShortcut("ctrl+shift+left", {
		description: "Paged footer: previous page",
		handler: () => navigate(-1),
	});

	pi.registerShortcut("ctrl+shift+right", {
		description: "Paged footer: next page",
		handler: () => navigate(1),
	});

	pi.registerCommand("swipe-footer", {
		description: "Toggle paged or unpaged wrapped footer",
		handler: (_args, c) => {
			paged = !paged;
			ctx = c;
			updateInteraction?.();
			tui?.requestRender();
			c.ui.notify(`Paged footer ${paged ? "enabled" : "disabled"}`, "info");
		},
	});
}
