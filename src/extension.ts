
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export function activate(context: vscode.ExtensionContext) {
	console.log('Congratulations, your extension "tsv-eiya-to-json" is now active!');
	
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
			
			// TSVをJSONに変換
			const jsonData = convertTsvToJson(tsvContent);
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

function convertTsvToJson(tsvContent: string): any[] {
	const lines = tsvContent.trim().split('\n');
	if (lines.length === 0) {
		return [];
	}
	
	// すべての行をデータとして処理（ヘッダーなし）
	const jsonData = [];
	for (let i = 0; i < lines.length; i++) {
		const values = lines[i].split('\t');
		jsonData.push(values.map(value => value.trim()));
	}
	
	return jsonData;
}

export function deactivate() {}
