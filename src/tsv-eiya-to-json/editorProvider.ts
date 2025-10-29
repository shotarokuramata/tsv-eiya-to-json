/**
 * カスタムエディタプロバイダー
 * extension.tsから抽出（動作は完全に同一）
 */

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { XmlSchemaResolver } from './xmlSchemaResolver';
import { convertTsvToJson, convertJsonToTsv } from './converter';
import { getHtmlForWebview } from './webviewContent';
import { XmlFileInfo } from './types';

export class TsvJsonEditorProvider implements vscode.CustomTextEditorProvider {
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
		webviewPanel.webview.html = getHtmlForWebview();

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

	private async updateTextDocument(document: vscode.TextDocument, jsonData: any[], webviewPanel?: vscode.WebviewPanel): Promise<void> {
		const edit = new vscode.WorkspaceEdit();
		const tsvContent = convertJsonToTsv(jsonData, this.originalColumnOrder);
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

	private async findAllXmlFiles(workspacePath: string): Promise<XmlFileInfo[]> {
		const xmlFiles: XmlFileInfo[] = [];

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
