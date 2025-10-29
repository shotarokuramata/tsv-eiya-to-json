import * as vscode from 'vscode';
import { TsvJsonEditorProvider } from '../editorProvider';

/**
 * カスタムエディタプロバイダーを登録
 * @param context - 拡張機能のコンテキスト
 * @returns プロバイダーのDisposable
 */
export function registerCustomEditorProvider(context: vscode.ExtensionContext): vscode.Disposable {
	const provider = new TsvJsonEditorProvider(context);
	return vscode.window.registerCustomEditorProvider('tsv-eiya-to-json.tsvEditor', provider);
}
