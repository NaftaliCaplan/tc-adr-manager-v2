import * as vscode from "vscode";
import { lintAdr, LintSeverity } from "../adr/lint";

const SEVERITY: Record<LintSeverity, vscode.DiagnosticSeverity> = {
	error: vscode.DiagnosticSeverity.Error,
	warning: vscode.DiagnosticSeverity.Warning,
	information: vscode.DiagnosticSeverity.Information,
};

/**
 * The ADR linter's findings for a document (src/adr/lint.ts), as VS Code diagnostics.
 * @param doc The open document, unsaved edits included
 */
export function getDiagnostics(doc: vscode.TextDocument): vscode.Diagnostic[] {
	return lintAdr(doc.getText()).map((finding) => {
		const range = new vscode.Range(finding.start.line, finding.start.character, finding.end.line, finding.end.character);
		const diagnostic = new vscode.Diagnostic(range, finding.message, SEVERITY[finding.severity]);
		diagnostic.code = finding.code;
		diagnostic.source = "ADR Manager";
		return diagnostic;
	});
}
