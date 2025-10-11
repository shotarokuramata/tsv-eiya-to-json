
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { XmlSchemaResolver } from './xmlSchemaResolver';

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


export function convertTsvToJson(tsvContent: string, columnKeys: string[] = []): any[] {
	const lines = tsvContent.trim().split('\n');
	if (lines.length === 0 || (lines.length === 1 && lines[0] === '')) {
		return [];
	}

	// JSON配列のフォーマットパターンを検出
	const hasSpacedJsonFormat = detectSpacedJsonFormat(tsvContent);

	// すべての行をオブジェクトとして処理
	const jsonData = [];
	for (let i = 0; i < lines.length; i++) {
		const values = lines[i].split('\t');
		const rowObject: any = {};

		// フォーマット情報をメタデータとして保存
		rowObject.__jsonFormat = { hasSpacedFormat: hasSpacedJsonFormat };

		values.forEach((value, index) => {
			// JSON判定とパースのためだけにtrimした値を使う
			const valueForCheck = value.trim();
			let parsedValue: any = value; // 元の値を保持（文字列の場合は空白も含めて保持）

			// JSON文字列かどうかチェックしてパース
			if (valueForCheck.startsWith('{') || valueForCheck.startsWith('[')) {
				try {
					// JSON.parseにはtrim済みの値を渡す（前後の空白があるとパースエラーになるため）
					parsedValue = JSON.parse(valueForCheck);
				} catch (e) {
					// JSONパースに失敗した場合は元の値のまま
					parsedValue = value;
				}
			} else if (!isNaN(Number(valueForCheck)) && valueForCheck !== '' && !/^0\d/.test(valueForCheck)) {
				// 数値の場合のみ数値に変換（0始まりの文字列は除外）
				parsedValue = Number(valueForCheck);
			}
			// それ以外（通常の文字列）は元の値（trim前）をそのまま使う

			// キー名を決定（外部ファイルから取得、なければcol{index}）
			const keyName = columnKeys[index] || `col${index}`;
			rowObject[keyName] = parsedValue;
		});

		jsonData.push(rowObject);
	}

	return jsonData;
}

// JSON配列がスペース付きフォーマットかどうかを検出
function detectSpacedJsonFormat(tsvContent: string): boolean {
	const lines = tsvContent.trim().split('\n');
	for (const line of lines) {
		const values = line.split('\t');
		for (const value of values) {
			const trimmed = value.trim();
			if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
				// JSON形式の妥当性をチェック
				try {
					JSON.parse(trimmed);
					// 有効なJSONの場合のみスペース検査
					if (trimmed.includes('": "') || trimmed.includes('", "')) {
						return true; // スペース付きフォーマットを検出
					}
				} catch (e) {
					// JSONとしてパースできない場合は無視
					continue;
				}
			}
		}
	}
	return false; // スペースなしフォーマット
}

function jsonToTsv(jsonData: any[], originalColumnOrder: string[]): string {
	if (jsonData.length === 0) {
		return '';
	}

	// フォーマット情報を取得（最初の行から）
	const useSpacedFormat = jsonData[0]?.__jsonFormat?.hasSpacedFormat || false;

	const lines: string[] = [];
	for (const row of jsonData) {
		const values: string[] = [];

		// 元の列順序を保持
		for (const key of originalColumnOrder) {
			// メタデータはスキップ
			if (key === '__jsonFormat') {
				continue;
			}

			let value = row[key];
			if (typeof value === 'object' && value !== null) {
				// フォーマットに応じてJSON文字列を生成
				if (useSpacedFormat) {
					// 文字列内のカンマは保護しつつ、JSON構造のカンマとコロンにスペースを追加
					value = JSON.stringify(value, null, 0)
						.replace(/":(?! )/g, '": ')  // コロンの後にスペース追加（既にある場合は除外）
						.replace(/,"/g, ', "')  // プロパティキーの前のカンマにスペース追加
						.replace(/,\{/g, ', {');  // オブジェクトの前のカンマにスペース追加（配列内オブジェクト用）
				} else {
					value = JSON.stringify(value);
				}
			} else if (typeof value === 'number') {
				value = value.toString();
			} else if (value === undefined || value === null) {
				value = '';
			} else {
				value = String(value);
			}
			values.push(value);
		}

		lines.push(values.join('\t'));
	}

	return lines.join('\n');
}

class TsvJsonEditorProvider implements vscode.CustomTextEditorProvider {
	private originalColumnOrder: string[] = [];
	private isUpdatingFromWebview = false;
	private currentXmlFile: string | null = null;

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
			// 新しいXmlSchemaResolverを使用
			const resolver = new XmlSchemaResolver();
			const schemaResult = await resolver.resolveSchema(
				document.fileName,
				workspaceFolder.uri.fsPath
			);

			if (schemaResult?.tableSchema) {
				columnKeys = schemaResult.tableSchema.columns;
				this.currentXmlFile = schemaResult.xmlFilePath; // 現在のXMLファイルを記録
			}
		}

		// TSVをJSONに変換（ファイルシステムから直接読み込み）
		const tsvContent = fs.readFileSync(document.uri.fsPath, 'utf-8');
		const jsonData = convertTsvToJson(tsvContent, columnKeys);
		
		// 元の列順序を保存（XMLキーがある場合はそれを使用、なければJSONオブジェクトのキーから取得）
		if (columnKeys.length > 0) {
			this.originalColumnOrder = columnKeys;
		} else if (jsonData.length > 0) {
			this.originalColumnOrder = Object.keys(jsonData[0])
				.filter(key => key !== '__jsonFormat') // メタデータを除外
				.sort((a, b) => {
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
			async message => {
				switch (message.type) {
					case 'updateTsv':
						this.isUpdatingFromWebview = true;
						await this.updateTextDocument(document, message.jsonData, webviewPanel);
						this.isUpdatingFromWebview = false;
						break;
					case 'requestLatestData':
						// 最新データを送信
						try {
							const latestTsvContent = fs.readFileSync(document.uri.fsPath, 'utf-8');
							// 現在のXMLファイルからキーを取得（新しいリゾルバーを使用）
							let currentKeys: string[] = [];
							if (this.currentXmlFile) {
								const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
								if (workspaceFolder) {
									const resolver = new XmlSchemaResolver();
									const schemaResult = await resolver.resolveSchema(document.uri.fsPath, workspaceFolder.uri.fsPath);
									if (schemaResult?.tableSchema) {
										currentKeys = schemaResult.tableSchema.columns;
									}
								}
							}
							const latestJsonData = convertTsvToJson(latestTsvContent, currentKeys);
							this.originalColumnOrder = currentKeys.length > 0 ? currentKeys : this.originalColumnOrder;
							webviewPanel.webview.postMessage({
								type: 'updateJson',
								jsonData: latestJsonData
							});
						} catch (error) {
							console.error('Error reading latest TSV file:', error);
						}
						break;
					case 'requestXmlFiles':
						// 利用可能なXMLファイル一覧を送信
						try {
							const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
							if (workspaceFolder) {
								const xmlFiles = await this.findAllXmlFiles(workspaceFolder.uri.fsPath);
								webviewPanel.webview.postMessage({
									type: 'xmlFiles',
									xmlFiles: xmlFiles
								});
							}
						} catch (error) {
							console.error('Error finding XML files:', error);
						}
						break;
					case 'changeXmlMapping':
						// XMLマッピングを変更
						try {
							this.currentXmlFile = message.xmlFile || null;
							const latestTsvContent = fs.readFileSync(document.uri.fsPath, 'utf-8');

							// XMLマッピング変更時も新しいリゾルバーを使用
							let newKeys: string[] = [];
							if (this.currentXmlFile) {
								const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
								if (workspaceFolder) {
									const resolver = new XmlSchemaResolver();
									const schemaResult = await resolver.resolveSchema(document.uri.fsPath, workspaceFolder.uri.fsPath);
									if (schemaResult?.tableSchema) {
										newKeys = schemaResult.tableSchema.columns;
									}
								}
							}

							const newJsonData = convertTsvToJson(latestTsvContent, newKeys);
							this.originalColumnOrder = newKeys.length > 0 ? newKeys : this.generateDefaultKeys(latestTsvContent);
							webviewPanel.webview.postMessage({
								type: 'updateJson',
								jsonData: newJsonData
							});
							// マッピング変更成功（ウェブビューにメッセージを送信）
							webviewPanel.webview.postMessage({
								type: 'showStatus',
								message: 'Mapping changed successfully',
								statusType: 'success'
							});
						} catch (error) {
							console.error('Error changing XML mapping:', error);
						}
						break;
				}
			},
			undefined,
			this.context.subscriptions
		);

		// ドキュメントの変更を監視（ウェブビューからの変更は除外）
		const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
			if (e.document.uri.toString() === document.uri.toString() && !this.isUpdatingFromWebview) {
				const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
				let updatedColumnKeys: string[] = [];
				
				if (workspaceFolder) {
					// 新しいXmlSchemaResolverを使用
					const resolver = new XmlSchemaResolver();
					resolver.resolveSchema(document.fileName, workspaceFolder.uri.fsPath).then(schemaResult => {
						if (schemaResult?.tableSchema) {
							updatedColumnKeys = schemaResult.tableSchema.columns;
						}

						// ファイルシステムから直接読み込み
						try {
							const latestTsvContent = fs.readFileSync(document.uri.fsPath, 'utf-8');
							const newJsonData = convertTsvToJson(latestTsvContent, updatedColumnKeys);
							webviewPanel.webview.postMessage({
								type: 'updateJson',
								jsonData: newJsonData
							});
						} catch (error) {
							console.error('Error reading TSV file:', error);
						}
					});
				} else {
					try {
						const latestTsvContent = fs.readFileSync(document.uri.fsPath, 'utf-8');
						const newJsonData = convertTsvToJson(latestTsvContent, columnKeys);
						webviewPanel.webview.postMessage({
							type: 'updateJson',
							jsonData: newJsonData
						});
					} catch (error) {
						console.error('Error reading TSV file:', error);
					}
				}
			}
		});

		webviewPanel.onDidDispose(() => {
			changeDocumentSubscription.dispose();
		});
	}

	private getHtmlForWebview(_webview: vscode.Webview, _jsonData: any[]): string {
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
		.controls {
			display: flex;
			align-items: center;
			gap: 20px;
		}
		.xml-selector {
			display: flex;
			align-items: center;
			gap: 8px;
		}
		.xml-selector label {
			font-size: 12px;
			color: var(--vscode-foreground);
		}
		.xml-selector select {
			background-color: var(--vscode-dropdown-background);
			color: var(--vscode-dropdown-foreground);
			border: 1px solid var(--vscode-dropdown-border);
			padding: 4px 8px;
			font-size: 12px;
			border-radius: 2px;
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
		#monacoEditor {
			width: 100%;
			height: 100%;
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
	</style>
</head>
<body>
	<div class="header">
		<h2>TSV JSON Editor</h2>
		<div class="controls">
			<div class="xml-selector">
				<label for="xmlSelect">Key mapping:</label>
				<select id="xmlSelect" onchange="changeXmlMapping()">
					<option value="">No mapping (col0, col1, ...)</option>
				</select>
			</div>
			<div class="buttons">
				<button onclick="formatJson()" title="Format JSON (Alt+Shift+F)">Format</button>
				<button onclick="updateTsv()" title="Save to TSV (Ctrl+S)">Save</button>
			</div>
		</div>
	</div>
	<div class="editor-container">
		<div class="status" id="status"></div>
		<div id="monacoEditor"></div>
	</div>
	
	<script src="https://unpkg.com/monaco-editor@0.45.0/min/vs/loader.js"></script>

	<script>
		const vscode = acquireVsCodeApi();
		let monacoEditor = null;
		
		// Monaco Editor の初期化
		require.config({ paths: { vs: 'https://unpkg.com/monaco-editor@0.45.0/min/vs' } });
		require(['vs/editor/editor.main'], function () {
			// VSCodeのテーマに合わせる
			const isDark = document.body.getAttribute('data-vscode-theme-kind') === 'vscode-dark';
			
			monacoEditor = monaco.editor.create(document.getElementById('monacoEditor'), {
				value: '', // 初期値は空にして後で設定
				language: 'json',
				theme: isDark ? 'vs-dark' : 'vs',
				automaticLayout: true,
				fontSize: 14,
				fontFamily: 'var(--vscode-editor-font-family, "Courier New", monospace)',
				tabSize: 2,
				insertSpaces: true,
				formatOnPaste: true,
				formatOnType: true,
				minimap: { enabled: false },
				scrollBeyondLastLine: false,
				wordWrap: 'on',
				lineNumbers: 'on',
				folding: true,
				bracketPairColorization: { enabled: true }
			});
			
			// 初期化完了後に最新データと利用可能なXMLファイル一覧をリクエスト
			vscode.postMessage({ type: 'requestLatestData' });
			vscode.postMessage({ type: 'requestXmlFiles' });
			
			// キーボードショートカット
			monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, function() {
				updateTsv();
			});
			
			monacoEditor.addCommand(monaco.KeyMod.Alt | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, function() {
				formatJson();
			});
		});
		
		function updateTsv() {
			if (!monacoEditor) return;
			
			const jsonText = monacoEditor.getValue();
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
		
		function formatJson() {
			if (!monacoEditor) return;
			
			const jsonText = monacoEditor.getValue();
			try {
				const jsonData = JSON.parse(jsonText);
				monacoEditor.setValue(JSON.stringify(jsonData, null, 2));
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
		
		function changeXmlMapping() {
			const selectedXml = document.getElementById('xmlSelect').value;
			vscode.postMessage({
				type: 'changeXmlMapping',
				xmlFile: selectedXml
			});
		}
		
		window.addEventListener('message', event => {
			const message = event.data;
			switch (message.type) {
				case 'updateJson':
					if (monacoEditor) {
						monacoEditor.setValue(JSON.stringify(message.jsonData, null, 2));
					}
					break;
				case 'xmlFiles':
					const xmlSelect = document.getElementById('xmlSelect');
					// 既存のオプションをクリア（最初のデフォルトオプション以外）
					while (xmlSelect.children.length > 1) {
						xmlSelect.removeChild(xmlSelect.lastChild);
					}
					// XMLファイルオプションを追加
					message.xmlFiles.forEach(xmlFile => {
						const option = document.createElement('option');
						option.value = xmlFile.path;
						option.textContent = xmlFile.name;
						if (xmlFile.isActive) {
							option.selected = true;
						}
						xmlSelect.appendChild(option);
					});
					break;
				case 'showStatus':
					showStatus(message.message, message.statusType);
					break;
			}
		});
	</script>
</body>
</html>`;
	}

	private async updateTextDocument(document: vscode.TextDocument, jsonData: any[], webviewPanel?: vscode.WebviewPanel): Promise<void> {
		const edit = new vscode.WorkspaceEdit();
		const tsvContent = jsonToTsv(jsonData, this.originalColumnOrder);
		edit.replace(
			document.uri,
			new vscode.Range(0, 0, document.lineCount, 0),
			tsvContent
		);
		
		// 編集を適用してファイルを保存
		const success = await vscode.workspace.applyEdit(edit);
		if (success) {
			await document.save();
			
			// 保存後、ファイルシステムから最新データを読み込んでウェブビューに反映
			if (webviewPanel) {
				try {
					const latestTsvContent = fs.readFileSync(document.uri.fsPath, 'utf-8');
					const updatedJsonData = convertTsvToJson(latestTsvContent, this.originalColumnOrder);
					webviewPanel.webview.postMessage({
						type: 'updateJson',
						jsonData: updatedJsonData
					});
				} catch (error) {
					console.error('Error reading updated TSV file:', error);
				}
			}
		}
	}

	private async findAllXmlFiles(workspacePath: string): Promise<Array<{name: string, path: string, isActive: boolean}>> {
		const xmlFiles: Array<{name: string, path: string, isActive: boolean}> = [];
		
		const searchDirectory = async (dir: string): Promise<void> => {
			try {
				const entries = fs.readdirSync(dir, { withFileTypes: true });
				
				for (const entry of entries) {
					if (entry.isFile() && entry.name.endsWith('.xml')) {
						const fullPath = path.join(dir, entry.name);
						xmlFiles.push({
							name: entry.name,
							path: fullPath,
							isActive: fullPath === this.currentXmlFile
						});
					} else if (entry.isDirectory() && !entry.name.startsWith('.')) {
						await searchDirectory(path.join(dir, entry.name));
					}
				}
			} catch (error) {
				// ディレクトリアクセスエラーは無視
			}
		};
		
		await searchDirectory(workspacePath);
		return xmlFiles;
	}

	private generateDefaultKeys(tsvContent: string): string[] {
		const lines = tsvContent.trim().split('\n');
		if (lines.length === 0) {
			return [];
		}
		
		const firstLine = lines[0];
		const columnCount = firstLine.split('\t').length;
		const keys: string[] = [];
		
		for (let i = 0; i < columnCount; i++) {
			keys.push(`col${i}`);
		}
		
		return keys;
	}
}

export function deactivate() {}
