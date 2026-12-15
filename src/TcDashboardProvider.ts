import * as vscode from "vscode";

import type { AdrFields } from "./adr/model";
import { readAdr } from "./adr/read";
import { getAllMDs } from "./extension-functions";
import { TcConfidence } from "./plugins/tc-types";

type AdrEntry = {
	adr: AdrFields;
	/** False when the frontmatter has YAML problems, so its keys can't be edited. */
	frontmatterEditable: boolean;
	fullPath: string;
	fileName: string;
};

type TreeNode = CategoryNode | AdrNode | DetailNode;

class CategoryNode extends vscode.TreeItem {
	readonly kind = "category" as const;
	constructor(public readonly category: string, public readonly adrs: AdrEntry[]) {
		const label =
			category === "unannotated" ? "Unannotated" :
			category === "uncategorized" ? "Uncategorized (has TC fields)" :
			category;
		super(`${label} (${adrs.length})`, vscode.TreeItemCollapsibleState.Expanded);
		this.iconPath = new vscode.ThemeIcon(
			category === "unannotated" ? "question" :
			category === "uncategorized" ? "warning" :
			"tag"
		);
		this.contextValue = "tcCategory";
	}
}

class AdrNode extends vscode.TreeItem {
	readonly kind = "adr" as const;
	constructor(public readonly entry: AdrEntry) {
		const tc = entry.adr.tc;
		super(entry.adr.title || entry.fileName, vscode.TreeItemCollapsibleState.Collapsed);
		const yamlWarning = entry.frontmatterEditable ? "" : "  ⚠ frontmatter has YAML errors";
		this.description = (tc ? confidenceLabel(tc.confidence) : "no TC annotation") + yamlWarning;
		this.tooltip = tc?.benefit ?? "";
		this.iconPath = entry.frontmatterEditable ? confidenceIcon(tc?.confidence) : new vscode.ThemeIcon("warning");
		this.contextValue = "tcAdr";
		this.resourceUri = vscode.Uri.file(entry.fullPath);
		this.command = {
			command: "vscode.open",
			title: "Open ADR file",
			arguments: [this.resourceUri],
		};
	}
}

class DetailNode extends vscode.TreeItem {
	readonly kind = "detail" as const;
	constructor(label: string, value: string, icon?: string) {
		super(`${label}: ${value}`, vscode.TreeItemCollapsibleState.None);
		this.tooltip = value;
		if (icon) {
			this.iconPath = new vscode.ThemeIcon(icon);
		}
	}
}

const CONFIDENCE_NAMES = ["", "speculative", "low", "moderate", "high", "evidenced"];

/** Confidence as written: 1–5 are the scale; anything else is shown as is (TC lint flags it). */
const onScale = (c: number | null | undefined): c is TcConfidence => Number.isInteger(c) && c! >= 1 && c! <= 5;

function confidenceLabel(c: number | null | undefined): string {
	if (c === null || c === undefined) {
		return "";
	}
	return onScale(c) ? `${"●".repeat(c)}${"○".repeat(5 - c)}  ${CONFIDENCE_NAMES[c]}` : `${c} (not on the 1–5 scale)`;
}

const CONFIDENCE_COLORS: string[] = ["", "charts.red", "charts.orange", "charts.yellow", "charts.green", "terminal.ansiGreen"];

function confidenceIcon(c: number | null | undefined): vscode.ThemeIcon {
	if (!onScale(c)) {
		return new vscode.ThemeIcon("circle-outline");
	}
	return new vscode.ThemeIcon("circle-filled", new vscode.ThemeColor(CONFIDENCE_COLORS[c]));
}

export class TcDashboardProvider implements vscode.TreeDataProvider<TreeNode> {
	private readonly _onDidChangeTreeData = new vscode.EventEmitter<TreeNode | undefined | void>();
	readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

	refresh(): void {
		this._onDidChangeTreeData.fire();
	}

	getTreeItem(element: TreeNode): vscode.TreeItem {
		return element;
	}

	async getChildren(element?: TreeNode): Promise<TreeNode[]> {
		if (!element) {
			return this.getCategoryNodes();
		}
		if (element.kind === "category") {
			return element.adrs.map((e) => new AdrNode(e));
		}
		if (element.kind === "adr") {
			return this.getDetailNodes(element.entry);
		}
		return [];
	}

	private async getCategoryNodes(): Promise<CategoryNode[]> {
		if (!vscode.workspace.workspaceFolders?.length) {
			const placeholder = new CategoryNode("unannotated", []);
			placeholder.label = "No workspace open";
			placeholder.collapsibleState = vscode.TreeItemCollapsibleState.None;
			return [placeholder];
		}

		let mds: Awaited<ReturnType<typeof getAllMDs>>;
		try {
			mds = await getAllMDs();
		} catch (e) {
			const placeholder = new CategoryNode("unannotated", []);
			placeholder.label = "Could not read ADR directory";
			placeholder.collapsibleState = vscode.TreeItemCollapsibleState.None;
			return [placeholder];
		}
		if (!mds.length) {
			const placeholder = new CategoryNode("unannotated", []);
			placeholder.label = "No ADRs found in ADR directory";
			placeholder.collapsibleState = vscode.TreeItemCollapsibleState.None;
			return [placeholder];
		}

		const entries: AdrEntry[] = mds.map((m) => {
			const parsed = readAdr(m.adr);
			return { adr: parsed.fields, frontmatterEditable: parsed.frontmatter.editable, fullPath: m.fullPath, fileName: m.fileName };
		});

		const buckets = new Map<string, AdrEntry[]>();
		for (const e of entries) {
			let key: string;
			if (!e.adr.tc) {
				key = "unannotated";
			} else if (!e.adr.tc.category) {
				key = "uncategorized";
			} else {
				key = e.adr.tc.category;
			}
			const list = buckets.get(key) ?? [];
			list.push(e);
			buckets.set(key, list);
		}

		return [...buckets.entries()]
			.sort(([a], [b]) => {
				// unannotated and uncategorized sort last
				if (a === "unannotated") {return 1;}
				if (b === "unannotated") {return -1;}
				if (a === "uncategorized") {return 1;}
				if (b === "uncategorized") {return -1;}
				return a.localeCompare(b);
			})
			.map(([category, adrs]) => new CategoryNode(category, adrs));
	}

	private getDetailNodes(entry: AdrEntry): DetailNode[] {
		const tc = entry.adr.tc;
		if (!tc) {
			return [new DetailNode("Status", "No tc-* fields in this ADR", "info")];
		}
		const nodes: DetailNode[] = [
			new DetailNode("Benefit", tc.benefit || "—", "lightbulb"),
			new DetailNode("Category", tc.category, "tag"),
			new DetailNode("Conditions", tc.conditions || "—", "list-tree"),
			new DetailNode("Confidence", confidenceLabel(tc.confidence), "shield"),
			new DetailNode(
				"Signals",
				tc.signals.length ? tc.signals.join(", ") : "—",
				"pulse"
			),
		];
		if (tc.signalsNote) {
			nodes.push(new DetailNode("Signal note", tc.signalsNote, "comment"));
		}
		if (tc.status) {
			nodes.push(new DetailNode("Status", tc.status, "milestone"));
		}
		if (tc.related?.length) {
			nodes.push(new DetailNode("Related", tc.related.join(", "), "references"));
		}
		return nodes;
	}
}