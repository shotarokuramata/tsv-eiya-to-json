/**
 * TSV-EIYA-TO-JSON モジュール
 * 公開API - 他の拡張機能から利用可能
 */

// 型定義のエクスポート
export type { TableSchema, SchemaResolverResult, JsonFormatMetadata, XmlFileInfo } from './types';

// 変換関数のエクスポート
export { convertTsvToJson, convertJsonToTsv } from './converter';

// XMLスキーマリゾルバーのエクスポート
export { XmlSchemaResolver } from './xmlSchemaResolver';

// カスタムエディタプロバイダーのエクスポート
export { TsvJsonEditorProvider } from './editorProvider';

// WebViewコンテンツ生成のエクスポート
export { getHtmlForWebview } from './webviewContent';

// プロバイダー登録関数のエクスポート
export { registerCustomEditorProvider } from './providers';

// コマンド登録関数のエクスポート
export {
	registerOpenJsonEditorCommand,
	registerConvertTsvToJsonCommand
} from './commands';
