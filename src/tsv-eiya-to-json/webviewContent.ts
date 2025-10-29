/**
 * WebView用HTML生成
 * extension.tsから抽出（内容は完全に同一）
 */

/**
 * WebView用のHTMLを生成
 * @returns HTML文字列
 */
export function getHtmlForWebview(): string {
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
