import * as assert from 'assert';
import * as vscode from 'vscode';
import { convertTsvToJson } from '../converter';
import { XmlSchemaResolver } from '../xmlSchemaResolver';

suite('TSV to JSON Extension Test Suite', () => {
	vscode.window.showInformationMessage('Start all tests.');

	suite('XmlSchemaResolver', () => {
		test('should extract columns from table content', () => {
			const tableContent = `
				<column import="1" type="text" comment="Name field">name</column>
				<column import="1" type="int" comment="Age field">age</column>
				<column import="1" type="text" comment="Title field">title</column>
			`;
			const resolver = new XmlSchemaResolver();
			const result = (resolver as any).extractColumnsFromTable(tableContent);
			assert.deepStrictEqual(result, ['name', 'age', 'title']);
		});

		test('should find table by fileName', () => {
			const xmlContent = `
				<schema>
					<table name="sample.user_data" fileName="user_data.tsv">
						<column import="1" type="text">username</column>
						<column import="1" type="int">user_id</column>
					</table>
				</schema>
			`;
			const resolver = new XmlSchemaResolver();
			const result = (resolver as any).findTableByFileName(xmlContent, 'user_data.tsv');
			assert.strictEqual(result?.name, 'sample.user_data');
			assert.strictEqual(result?.fileName, 'user_data.tsv');
			assert.deepStrictEqual(result?.columns, ['username', 'user_id']);
		});

		test('should extract suffix from directory with hyphens', () => {
			// ハイフン区切りの最後を取得するロジックをテスト
			const testCases = [
				{ dir: 'data-service-production', expected: 'production' },
				{ dir: 'my-project-data-source', expected: 'source' },
				{ dir: 'single-word', expected: 'word' },
				{ dir: 'no-hyphen', expected: 'hyphen' }
			];

			testCases.forEach(testCase => {
				const match = testCase.dir.match(/-([^-]+)$/);
				const suffix = match ? match[1] : null;
				assert.strictEqual(suffix, testCase.expected, `Failed for directory: ${testCase.dir}`);
			});
		});

		test('should not extract suffix from directory without hyphens', () => {
			const dirName = 'singlename';
			const match = dirName.match(/-([^-]+)$/);
			assert.strictEqual(match, null);
		});
	});

	suite('convertTsvToJson', () => {
		test('should convert simple TSV without keys', () => {
			const tsv = 'John\t25\t100';
			const result = convertTsvToJson(tsv);
			assert.deepStrictEqual(result, [
				{ col0: 'John', col1: 25, col2: 100, __jsonFormat: { hasSpacedFormat: false } }
			]);
		});

		test('should convert TSV with custom keys', () => {
			const tsv = 'John\t25\t100';
			const keys = ['name', 'age', 'score'];
			const result = convertTsvToJson(tsv, keys);
			assert.deepStrictEqual(result, [
				{ name: 'John', age: 25, score: 100, __jsonFormat: { hasSpacedFormat: false } }
			]);
		});

		test('should handle multiple rows', () => {
			const tsv = 'John\t25\t100\nJane\t30\t95';
			const keys = ['name', 'age', 'score'];
			const result = convertTsvToJson(tsv, keys);
			assert.deepStrictEqual(result, [
				{ name: 'John', age: 25, score: 100, __jsonFormat: { hasSpacedFormat: false } },
				{ name: 'Jane', age: 30, score: 95, __jsonFormat: { hasSpacedFormat: false } }
			]);
		});

		test('should parse JSON strings in TSV', () => {
			const tsv = 'John\t25\t{"department":"engineering","level":"senior"}';
			const keys = ['name', 'age', 'info'];
			const result = convertTsvToJson(tsv, keys);
			assert.deepStrictEqual(result, [
				{
					name: 'John',
					age: 25,
					info: { department: 'engineering', level: 'senior' },
					__jsonFormat: { hasSpacedFormat: false }
				}
			]);
		});

		test('should handle empty TSV', () => {
			const tsv = '';
			const result = convertTsvToJson(tsv);
			assert.deepStrictEqual(result, []);
		});

		test('should fallback to col{index} when keys are insufficient', () => {
			const tsv = 'John\t25\t100\textra';
			const keys = ['name', 'age'];
			const result = convertTsvToJson(tsv, keys);
			assert.deepStrictEqual(result, [
				{ name: 'John', age: 25, col2: 100, col3: 'extra', __jsonFormat: { hasSpacedFormat: false } }
			]);
		});
	});
});
