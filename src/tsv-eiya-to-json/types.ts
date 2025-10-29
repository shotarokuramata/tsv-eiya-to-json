/**
 * TSV-EIYA-TO-JSON 共通型定義
 * 既存の動作を維持するための型定義
 */

/**
 * テーブルスキーマ定義
 */
export interface TableSchema {
	name: string;
	fileName: string;
	columns: string[];
}

/**
 * スキーマリゾルバーの結果
 */
export interface SchemaResolverResult {
	xmlFilePath: string;
	tableSchema: TableSchema | null;
}

/**
 * JSONフォーマット情報（内部メタデータ）
 */
export interface JsonFormatMetadata {
	hasSpacedFormat: boolean;
}

/**
 * XMLファイル情報
 */
export interface XmlFileInfo {
	name: string;
	path: string;
	isActive: boolean;
}
