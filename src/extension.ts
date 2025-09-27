
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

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
				// 現在のファイル名を取得
				const currentFileName = activeEditor.document.fileName;
				const baseName = path.basename(currentFileName, path.extname(currentFileName));
				
				// 対応するXMLファイルを検索
				const xmlFilePath = await findXmlKeysFile(workspaceFolder.uri.fsPath, baseName);
				
				if (xmlFilePath) {
					try {
						const keysContent = fs.readFileSync(xmlFilePath, 'utf-8');
						columnKeys = parseXmlKeys(keysContent);
					} catch (error) {
						vscode.window.showWarningMessage(`Error reading keys file: ${error}`);
					}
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

async function findXmlKeysFile(workspacePath: string, baseName: string): Promise<string | null> {
	// 検索パターン: baseName.xml, baseName-keys.xml, keys-baseName.xml
	const possibleNames = [
		`${baseName}.xml`,
		`${baseName}-keys.xml`,
		`keys-${baseName}.xml`
	];
	
	// ワークスペース内を再帰的に検索
	async function searchDirectory(dir: string): Promise<string | null> {
		try {
			const entries = fs.readdirSync(dir, { withFileTypes: true });
			
			// まず現在のディレクトリで対象ファイルを検索
			for (const name of possibleNames) {
				const filePath = path.join(dir, name);
				if (fs.existsSync(filePath)) {
					return filePath;
				}
			}
			
			// サブディレクトリを検索
			for (const entry of entries) {
				if (entry.isDirectory() && !entry.name.startsWith('.')) {
					const result = await searchDirectory(path.join(dir, entry.name));
					if (result) {
						return result;
					}
				}
			}
		} catch (error) {
			// ディレクトリアクセスエラーは無視
		}
		
		return null;
	}
	
	return await searchDirectory(workspacePath);
}

export function parseXmlKeys(xmlContent: string): string[] {
	const keys: string[] = [];
	// 簡単なXMLパース（<key>値</key>形式を想定）
	const keyMatches = xmlContent.match(/<key[^>]*>(.*?)<\/key>/g);
	if (keyMatches) {
		keyMatches.forEach(match => {
			const value = match.replace(/<key[^>]*>(.*?)<\/key>/, '$1').trim();
			keys.push(value);
		});
	}
	return keys;
}

export function convertTsvToJson(tsvContent: string, columnKeys: string[] = []): any[] {
	const lines = tsvContent.trim().split('\n');
	if (lines.length === 0 || (lines.length === 1 && lines[0] === '')) {
		return [];
	}
	
	// すべての行をオブジェクトとして処理
	const jsonData = [];
	for (let i = 0; i < lines.length; i++) {
		const values = lines[i].split('\t');
		const rowObject: any = {};
		
		values.forEach((value, index) => {
			const trimmedValue = value.trim();
			let parsedValue: any = trimmedValue;
			
			// JSON文字列かどうかチェックしてパース
			if (trimmedValue.startsWith('{') || trimmedValue.startsWith('[')) {
				try {
					parsedValue = JSON.parse(trimmedValue);
				} catch (e) {
					// JSONパースに失敗した場合は文字列のまま
					parsedValue = trimmedValue;
				}
			} else if (!isNaN(Number(trimmedValue)) && trimmedValue !== '') {
				// 数値の場合は数値に変換
				parsedValue = Number(trimmedValue);
			}
			
			// キー名を決定（外部ファイルから取得、なければcol{index}）
			const keyName = columnKeys[index] || `col${index}`;
			rowObject[keyName] = parsedValue;
		});
		
		jsonData.push(rowObject);
	}
	
	return jsonData;
}

function jsonToTsv(jsonData: any[], originalColumnOrder: string[]): string {
	if (jsonData.length === 0) {
		return '';
	}
	
	const lines: string[] = [];
	for (const row of jsonData) {
		const values: string[] = [];
		
		// 元の列順序を保持
		for (const key of originalColumnOrder) {
			let value = row[key];
			if (typeof value === 'object' && value !== null) {
				value = JSON.stringify(value);
			} else if (typeof value === 'number') {
				value = value.toString();
			}
			values.push(value || '');
		}
		
		lines.push(values.join('\t'));
	}
	
	return lines.join('\n');
}

class TsvJsonEditorProvider implements vscode.CustomTextEditorProvider {
	private originalColumnOrder: string[] = [];

	constructor(private readonly context: vscode.ExtensionContext) {}

	public async resolveCustomTextEditor(
		document: vscode.TextDocument,
		webviewPanel: vscode.WebviewPanel,
		_token: vscode.CancellationToken
	): Promise<void> {
		webviewPanel.webview.options = {
			enableScripts: true,
		};

		// XMLキーファイルを検索
		const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
		let columnKeys: string[] = [];
		
		if (workspaceFolder) {
			const baseName = path.basename(document.fileName, path.extname(document.fileName));
			const xmlFilePath = await findXmlKeysFile(workspaceFolder.uri.fsPath, baseName);
			
			if (xmlFilePath) {
				try {
					const keysContent = fs.readFileSync(xmlFilePath, 'utf-8');
					columnKeys = parseXmlKeys(keysContent);
				} catch (error) {
					console.error('Error reading keys file:', error);
				}
			}
		}

		// TSVをJSONに変換
		const tsvContent = document.getText();
		const jsonData = convertTsvToJson(tsvContent, columnKeys);
		
		// 元の列順序を保存（XMLキーがある場合はそれを使用、なければJSONオブジェクトのキーから取得）
		if (columnKeys.length > 0) {
			this.originalColumnOrder = columnKeys;
		} else if (jsonData.length > 0) {
			this.originalColumnOrder = Object.keys(jsonData[0]).sort((a, b) => {
				// col0, col1... の順序を保つ
				const aNum = a.match(/^col(\d+)$/);
				const bNum = b.match(/^col(\d+)$/);
				if (aNum && bNum) {
					return parseInt(aNum[1]) - parseInt(bNum[1]);
				}
				return a.localeCompare(b);
			});
		}

		// ウェブビューのHTMLを設定
		webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview, jsonData);

		// ウェブビューからのメッセージを監視
		webviewPanel.webview.onDidReceiveMessage(
			message => {
				switch (message.type) {
					case 'updateTsv':
						this.updateTextDocument(document, message.jsonData);
						break;
				}
			},
			undefined,
			this.context.subscriptions
		);

		// ドキュメントの変更を監視
		const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
			if (e.document.uri.toString() === document.uri.toString()) {
				const newJsonData = convertTsvToJson(e.document.getText(), columnKeys);
				webviewPanel.webview.postMessage({
					type: 'updateJson',
					jsonData: newJsonData
				});
			}
		});

		webviewPanel.onDidDispose(() => {
			changeDocumentSubscription.dispose();
		});
	}

	private getHtmlForWebview(_webview: vscode.Webview, jsonData: any[]): string {
		return `<!DOCTYPE html>
<html lang="en">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>TSV JSON Editor</title>
	<style>
		body {
			font-family: var(--vscode-font-family);
			color: var(--vscode-foreground);
			background-color: var(--vscode-editor-background);
			padding: 0;
			margin: 0;
			height: 100vh;
			display: flex;
			flex-direction: column;
		}
		.header {
			padding: 10px 20px;
			background-color: var(--vscode-titleBar-activeBackground);
			border-bottom: 1px solid var(--vscode-panel-border);
			display: flex;
			justify-content: space-between;
			align-items: center;
		}
		.header h2 {
			margin: 0;
			font-size: 14px;
			font-weight: 600;
		}
		.buttons {
			display: flex;
			gap: 8px;
		}
		button {
			background-color: var(--vscode-button-background);
			color: var(--vscode-button-foreground);
			border: none;
			padding: 6px 12px;
			font-size: 12px;
			cursor: pointer;
			border-radius: 2px;
		}
		button:hover {
			background-color: var(--vscode-button-hoverBackground);
		}
		.editor-container {
			flex: 1;
			position: relative;
		}
		#jsonEditor {
			width: 100%;
			height: 100%;
			font-family: var(--vscode-editor-font-family), 'Courier New', monospace;
			font-size: var(--vscode-editor-font-size, 14px);
			background-color: var(--vscode-editor-background);
			color: var(--vscode-editor-foreground);
			border: none;
			padding: 20px;
			resize: none;
			outline: none;
			box-sizing: border-box;
			line-height: 1.5;
			tab-size: 2;
		}
		.status {
			position: absolute;
			top: 10px;
			right: 20px;
			padding: 8px 12px;
			border-radius: 4px;
			font-size: 12px;
			z-index: 1000;
			opacity: 0;
			transition: opacity 0.3s ease;
		}
		.status.show {
			opacity: 1;
		}
		.success {
			background-color: var(--vscode-inputValidation-infoBackground);
			color: var(--vscode-inputValidation-infoForeground);
			border: 1px solid var(--vscode-inputValidation-infoBorder);
		}
		.error {
			background-color: var(--vscode-inputValidation-errorBackground);
			color: var(--vscode-inputValidation-errorForeground);
			border: 1px solid var(--vscode-inputValidation-errorBorder);
		}
		/* JSON syntax highlighting via CSS */
		.json-string { color: var(--vscode-debugTokenExpression-string); }
		.json-number { color: var(--vscode-debugTokenExpression-number); }
		.json-boolean { color: var(--vscode-debugTokenExpression-boolean); }
		.json-null { color: var(--vscode-debugTokenExpression-name); }
		.json-key { color: var(--vscode-debugTokenExpression-name); }
	</style>
</head>
<body>
	<div class="header">
		<h2>TSV JSON Editor</h2>
		<div class="buttons">
			<button onclick="formatJson()" title="Format JSON (Alt+Shift+F)">Format</button>
			<button onclick="updateTsv()" title="Save to TSV (Ctrl+S)">Save</button>
		</div>
	</div>
	<div class="editor-container">
		<div class="status" id="status"></div>
		<textarea id="jsonEditor" placeholder="JSON data will appear here..." spellcheck="false">${JSON.stringify(jsonData, null, 2)}</textarea>
	</div>

	<script>
		const vscode = acquireVsCodeApi();
		
		function updateTsv() {
			const jsonText = document.getElementById('jsonEditor').value;
			try {
				const jsonData = JSON.parse(jsonText);
				vscode.postMessage({
					type: 'updateTsv',
					jsonData: jsonData
				});
				showStatus('TSV updated successfully', 'success');
			} catch (error) {
				showStatus('Invalid JSON: ' + error.message, 'error');
			}
		}
		
		// キーボードショートカット
		document.addEventListener('keydown', function(event) {
			// Ctrl+S / Cmd+S で保存
			if ((event.ctrlKey || event.metaKey) && event.key === 's') {
				event.preventDefault();
				updateTsv();
			}
			// Alt+Shift+F でフォーマット
			else if (event.altKey && event.shiftKey && event.key === 'F') {
				event.preventDefault();
				formatJson();
			}
		});
		
		// エディタのタブサイズとインデント設定
		const editor = document.getElementById('jsonEditor');
		editor.addEventListener('keydown', function(event) {
			// Tabキーでスペース2個を挿入
			if (event.key === 'Tab') {
				event.preventDefault();
				const start = this.selectionStart;
				const end = this.selectionEnd;
				this.value = this.value.substring(0, start) + '  ' + this.value.substring(end);
				this.selectionStart = this.selectionEnd = start + 2;
			}
		});
		
		function formatJson() {
			const jsonText = document.getElementById('jsonEditor').value;
			try {
				const jsonData = JSON.parse(jsonText);
				document.getElementById('jsonEditor').value = JSON.stringify(jsonData, null, 2);
				showStatus('JSON formatted', 'success');
			} catch (error) {
				showStatus('Invalid JSON: ' + error.message, 'error');
			}
		}
		
		function showStatus(message, type) {
			const status = document.getElementById('status');
			status.textContent = message;
			status.className = 'status ' + type + ' show';
			setTimeout(() => {
				status.className = 'status ' + type;
				setTimeout(() => {
					status.textContent = '';
					status.className = 'status';
				}, 300);
			}, 2500);
		}
		
		window.addEventListener('message', event => {
			const message = event.data;
			switch (message.type) {
				case 'updateJson':
					document.getElementById('jsonEditor').value = JSON.stringify(message.jsonData, null, 2);
					break;
			}
		});
		
		// オプション: リアルタイム保存（1秒後に自動保存）
		let saveTimeout;
		document.getElementById('jsonEditor').addEventListener('input', function() {
			clearTimeout(saveTimeout);
			saveTimeout = setTimeout(() => {
				// 自動保存は一時的に無効化（手動保存のみ）
				// updateTsv();
			}, 1000);
		});
	</script>
</body>
</html>`;
	}

	private updateTextDocument(document: vscode.TextDocument, jsonData: any[]): void {
		const edit = new vscode.WorkspaceEdit();
		const tsvContent = jsonToTsv(jsonData, this.originalColumnOrder);
		edit.replace(
			document.uri,
			new vscode.Range(0, 0, document.lineCount, 0),
			tsvContent
		);
		vscode.workspace.applyEdit(edit);
	}
}

export function deactivate() {}
