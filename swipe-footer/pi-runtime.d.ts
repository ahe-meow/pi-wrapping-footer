// Pi injects these modules when it loads an extension. This file only supplies
// local editor types; it has no runtime effect and adds no dependencies.

declare const process: {
	env: Record<string, string | undefined>;
};

declare module "@earendil-works/pi-ai" {
	export interface AssistantMessage {
		role: "assistant";
		usage: {
			input: number;
			output: number;
			cost: { total: number };
		};
	}
}

declare module "@earendil-works/pi-tui" {
	export interface Theme {
		fg(color: string, text: string): string;
	}

	export interface TUI {
		terminal: { rows: number; columns: number };
		requestRender(force?: boolean): void;
	}

	export class TuiAltScreen {
		terminal: { rows: number; columns: number };
		isOverlayFocused(): boolean;
		handleViewportInput(data: string): unknown;
	}

	export function truncateToWidth(
		text: string,
		width: number,
		ellipsis?: string,
	): string;
	export function visibleWidth(text: string): number;
	export function wrapTextWithAnsi(text: string, width: number): string[];
}

declare module "@earendil-works/pi-coding-agent" {
	interface FooterData {
		getGitBranch(): string | null;
		getExtensionStatuses(): ReadonlyMap<string, string>;
		getAvailableProviderCount(): number;
		onBranchChange(callback: () => void): () => void;
	}

	interface FooterContext {
		terminal: { rows: number; columns: number };
		requestRender(force?: boolean): void;
	}

	export interface ExtensionContext {
		mode: string;
		cwd: string;
		thinkingLevel: string;
		model?: { provider: string; id: string };
		sessionManager: {
			getSessionName(): string | undefined;
			getLeafId(): string | null;
			getBranch(): Array<{
				type: string;
				message: import("@earendil-works/pi-ai").AssistantMessage;
			}>;
		};
		ui: {
			setFooter(
				factory:
					| ((
							tui: FooterContext,
							theme: import("@earendil-works/pi-tui").Theme,
							footerData: FooterData,
					  ) => {
							dispose?(): void;
							invalidate(): void;
							render(width: number): string[];
					  })
					| undefined,
			): void;
			notify(message: string, level: "info" | "warning" | "error"): void;
		};
		getContextUsage(): { percent: number | null } | undefined;
	}

	export interface ExtensionAPI {
		on(event: string, handler: (...args: any[]) => unknown): void;
		registerShortcut(
			shortcut: string,
			options: {
				description: string;
				handler: (ctx: ExtensionContext) => unknown;
			},
		): void;
		registerCommand(
			name: string,
			options: {
				description: string;
				handler: (args: string, ctx: ExtensionContext) => unknown;
			},
		): void;
	}
}
