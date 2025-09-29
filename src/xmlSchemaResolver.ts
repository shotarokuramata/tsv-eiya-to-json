import * as fs from 'fs';
import * as path from 'path';

export interface TableSchema {
	name: string;
	fileName: string;
	columns: string[];
}

export interface SchemaResolverResult {
	xmlFilePath: string;
	tableSchema: TableSchema | null;
}

/**
 * TSVファイルに対応するXMLスキーマとテーブル定義を発見する
 */
export class XmlSchemaResolver {

	/**
	 * TSVファイルパスから対応するXMLスキーマファイルとテーブル定義を検索
	 * @param tsvFilePath TSVファイルの絶対パス
	 * @param workspacePath ワークスペースのルートパス
	 * @returns XMLファイルパスとテーブルスキーマ
	 */
	async resolveSchema(tsvFilePath: string, workspacePath: string): Promise<SchemaResolverResult | null> {
		// 1. ディレクトリベースでの検索を試行
		const directoryBasedResult = await this.findSchemaByDirectory(tsvFilePath, workspacePath);
		if (directoryBasedResult) {
			return directoryBasedResult;
		}

		// 2. 従来の方式（ファイル名ベース）での検索をフォールバック
		const fileName = path.basename(tsvFilePath, path.extname(tsvFilePath));
		const legacyXmlPath = await this.findXmlKeysFileLegacy(workspacePath, fileName);
		if (legacyXmlPath) {
			const columns = this.parseXmlKeysLegacy(fs.readFileSync(legacyXmlPath, 'utf-8'));
			return {
				xmlFilePath: legacyXmlPath,
				tableSchema: {
					name: fileName,
					fileName: path.basename(tsvFilePath),
					columns: columns
				}
			};
		}

		return null;
	}

	/**
	 * ディレクトリベースでのスキーマ検索
	 */
	private async findSchemaByDirectory(tsvFilePath: string, workspacePath: string): Promise<SchemaResolverResult | null> {
		// TSVファイルのディレクトリパスを取得
		const tsvDir = path.dirname(tsvFilePath);
		const tsvFileName = path.basename(tsvFilePath);

		// ディレクトリ名からsuffixを抽出 (ハイフン区切りの最後を取得)
		const dirName = path.basename(tsvDir);
		const suffixMatch = dirName.match(/-([^-]+)$/);

		if (!suffixMatch) {
			return null;
		}

		const suffix = suffixMatch[1];
		const schemaFileName = `schema_${suffix}.xml`;

		// ワークスペース内でschema_{suffix}.xmlを検索
		const schemaFilePath = await this.findFileInWorkspace(workspacePath, schemaFileName);
		if (!schemaFilePath) {
			return null;
		}

		// XMLファイルからテーブル定義を検索
		try {
			const xmlContent = fs.readFileSync(schemaFilePath, 'utf-8');
			const tableSchema = this.findTableByFileName(xmlContent, tsvFileName);

			if (tableSchema) {
				return {
					xmlFilePath: schemaFilePath,
					tableSchema: tableSchema
				};
			}
		} catch (error) {
			console.error('Error reading schema file:', error);
		}

		return null;
	}

	/**
	 * ワークスペース内で指定されたファイル名のファイルを検索
	 */
	private async findFileInWorkspace(workspacePath: string, fileName: string): Promise<string | null> {
		const searchDirectory = async (dir: string): Promise<string | null> => {
			try {
				const entries = fs.readdirSync(dir, { withFileTypes: true });

				// 現在のディレクトリで対象ファイルを検索
				for (const entry of entries) {
					if (entry.isFile() && entry.name === fileName) {
						return path.join(dir, entry.name);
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
		};

		return await searchDirectory(workspacePath);
	}

	/**
	 * XMLファイル内からfileName属性でテーブルを検索
	 */
	private findTableByFileName(xmlContent: string, targetFileName: string): TableSchema | null {
		// <table>要素を検索
		const tableRegex = /<table[^>]*fileName="([^"]*)"[^>]*>(.*?)<\/table>/gs;
		let match;

		while ((match = tableRegex.exec(xmlContent)) !== null) {
			const fileName = match[1];
			const tableContent = match[2];

			if (fileName === targetFileName) {
				// name属性を取得
				const nameMatch = xmlContent.match(new RegExp(`<table[^>]*fileName="${fileName}"[^>]*name="([^"]*)"`, 'i'));
				const tableName = nameMatch ? nameMatch[1] : '';

				// カラム名を抽出
				const columns = this.extractColumnsFromTable(tableContent);

				return {
					name: tableName,
					fileName: fileName,
					columns: columns
				};
			}
		}

		return null;
	}

	/**
	 * テーブル定義からカラム名を抽出
	 */
	private extractColumnsFromTable(tableContent: string): string[] {
		const columns: string[] = [];
		// <column>要素からテキスト内容を抽出
		const columnMatches = tableContent.match(/<column[^>]*>(.*?)<\/column>/g);

		if (columnMatches) {
			columnMatches.forEach(match => {
				const columnName = match.replace(/<column[^>]*>(.*?)<\/column>/, '$1').trim();
				if (columnName) {
					columns.push(columnName);
				}
			});
		}

		return columns;
	}

	/**
	 * 従来方式のXMLファイル検索（フォールバック用）
	 */
	private async findXmlKeysFileLegacy(workspacePath: string, baseName: string): Promise<string | null> {
		const possibleNames = [
			`${baseName}.xml`,
			`${baseName}-keys.xml`,
			`keys-${baseName}.xml`
		];

		const searchDirectory = async (dir: string): Promise<string | null> => {
			try {
				const entries = fs.readdirSync(dir, { withFileTypes: true });

				// 現在のディレクトリで対象ファイルを検索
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
		};

		return await searchDirectory(workspacePath);
	}

	/**
	 * 従来方式のXMLキー解析（フォールバック用）
	 */
	private parseXmlKeysLegacy(xmlContent: string): string[] {
		const keys: string[] = [];
		const keyMatches = xmlContent.match(/<key[^>]*>(.*?)<\/key>/g);
		if (keyMatches) {
			keyMatches.forEach(match => {
				const value = match.replace(/<key[^>]*>(.*?)<\/key>/, '$1').trim();
				keys.push(value);
			});
		}
		return keys;
	}
}