import * as vscode from 'vscode';
import {
	convertTsvToJson,
	XmlSchemaResolver,
	TsvJsonEditorProvider
} from './tsv-eiya-to-json';

export function activate(context: vscode.ExtensionContext) {
	console.log('Congratulations, your extension "tsv-eiya-to-json" is now active!');

	// カスタムエディタの登録
	const provider = new TsvJsonEditorProvider(context);
	const customEditorDisposable = vscode.window.registerCustomEditorProvider('tsv-eiya-to-json.tsvEditor', provider);
	context.subscriptions.push(customEditorDisposable);

	// JSON Editor で開くコマンド
	const openJsonEditorDisposable = vscode.commands.registerCommand('tsv-eiya-to-json.openJsonEditor', async (uri?: vscode.Uri) => {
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
	context.subscriptions.push(openJsonEditorDisposable);

	const disposable = vscode.commands.registerCommand('tsv-eiya-to-json.convertTsvToJson', async () => {
		try {
			// 現在のエディタを取得
			const activeEditor = vscode.window.activeTextEditor;
			if (!activeEditor) {
				// エディタが開いていない場合はファイルを選択
				const tsvFileUri = await vscode.window.showOpenDialog({
					canSelectFiles: true,
					canSelectFolders: false,
					canSelectMany: false,
					filters: {
						'TSV Files': ['tsv'],
						'All Files': ['*']
					}
				});

				if (!tsvFileUri || tsvFileUri.length === 0) {
					return;
				}

				// ファイルを開く
				const document = await vscode.workspace.openTextDocument(tsvFileUri[0]);
				await vscode.window.showTextDocument(document);
				return;
			}

			// 現在のドキュメントのTSV内容を取得
			const tsvContent = activeEditor.document.getText();

			// キー設定ファイルを探す
			const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
			let columnKeys: string[] = [];

			if (workspaceFolder) {
				// 新しいXmlSchemaResolverを使用
				const resolver = new XmlSchemaResolver();
				const schemaResult = await resolver.resolveSchema(
					activeEditor.document.fileName,
					workspaceFolder.uri.fsPath
				);

				if (schemaResult?.tableSchema) {
					columnKeys = schemaResult.tableSchema.columns;
				}
			}

			// TSVをJSONに変換
			const jsonData = convertTsvToJson(tsvContent, columnKeys);
			const jsonString = JSON.stringify(jsonData, null, 2);

			// 新しいドキュメントでJSON表示
			const jsonDocument = await vscode.workspace.openTextDocument({
				content: jsonString,
				language: 'json'
			});

			await vscode.window.showTextDocument(jsonDocument, vscode.ViewColumn.Beside);

			vscode.window.showInformationMessage('TSV converted to JSON view');

		} catch (error) {
			vscode.window.showErrorMessage(`Error converting TSV to JSON: ${error}`);
		}
	});

	context.subscriptions.push(disposable);
}

export function deactivate() {}

// 後方互換性のため、以前の関数をエクスポート
export { convertTsvToJson } from './tsv-eiya-to-json';
