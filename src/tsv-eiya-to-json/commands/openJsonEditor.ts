import * as vscode from 'vscode';

/**
 * JSON Editor でTSVファイルを開くコマンドを登録
 * @returns コマンドのDisposable
 */
export function registerOpenJsonEditorCommand(): vscode.Disposable {
	return vscode.commands.registerCommand('tsv-eiya-to-json.openJsonEditor', async (uri?: vscode.Uri) => {
		// 現在のエディタまたは渡されたURIからファイルを取得
		const targetUri = uri || vscode.window.activeTextEditor?.document.uri;
		if (!targetUri) {
			vscode.window.showErrorMessage('No TSV file selected');
			return;
		}

		// TSVファイルかチェック
		if (!targetUri.fsPath.endsWith('.tsv')) {
			vscode.window.showErrorMessage('Please select a TSV file');
			return;
		}

		// カスタムエディタで開く
		await vscode.commands.executeCommand('vscode.openWith', targetUri, 'tsv-eiya-to-json.tsvEditor');
	});
}
