import * as vscode from 'vscode';
import {
	registerCustomEditorProvider,
	registerOpenJsonEditorCommand,
	registerConvertTsvToJsonCommand
} from './tsv-eiya-to-json';

export function activate(context: vscode.ExtensionContext) {
	console.log('Extension "tsv-eiya-to-json" is now active!');

	// カスタムエディタプロバイダーの登録
	context.subscriptions.push(
		registerCustomEditorProvider(context)
	);

	// コマンドの登録
	context.subscriptions.push(
		registerOpenJsonEditorCommand(),
		registerConvertTsvToJsonCommand()
	);
}

export function deactivate() {}

// 後方互換性のため、以前の関数をエクスポート
export { convertTsvToJson } from './tsv-eiya-to-json';
