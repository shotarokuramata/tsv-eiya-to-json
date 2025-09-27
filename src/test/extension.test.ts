import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseXmlKeys, convertTsvToJson } from '../extension';

suite('TSV to JSON Extension Test Suite', () => {
	vscode.window.showInformationMessage('Start all tests.');

	suite('parseXmlKeys', () => {
		test('should parse simple XML keys', () => {
			const xml = `<?xml version="1.0" encoding="UTF-8"?>
<keys>
  <key>name</key>
  <key>age</key>
  <key>score</key>
</keys>`;
			const result = parseXmlKeys(xml);
			assert.deepStrictEqual(result, ['name', 'age', 'score']);
		});

		test('should handle empty XML', () => {
			const xml = `<?xml version="1.0" encoding="UTF-8"?>
<keys>
</keys>`;
			const result = parseXmlKeys(xml);
			assert.deepStrictEqual(result, []);
		});

		test('should handle XML with attributes', () => {
			const xml = `<?xml version="1.0" encoding="UTF-8"?>
<keys>
  <key type="string">username</key>
  <key type="number">count</key>
</keys>`;
			const result = parseXmlKeys(xml);
			assert.deepStrictEqual(result, ['username', 'count']);
		});
	});

	suite('convertTsvToJson', () => {
		test('should convert simple TSV without keys', () => {
			const tsv = 'John\t25\t100';
			const result = convertTsvToJson(tsv);
			assert.deepStrictEqual(result, [
				{ col0: 'John', col1: 25, col2: 100 }
			]);
		});

		test('should convert TSV with custom keys', () => {
			const tsv = 'John\t25\t100';
			const keys = ['name', 'age', 'score'];
			const result = convertTsvToJson(tsv, keys);
			assert.deepStrictEqual(result, [
				{ name: 'John', age: 25, score: 100 }
			]);
		});

		test('should handle multiple rows', () => {
			const tsv = 'John\t25\t100\nJane\t30\t95';
			const keys = ['name', 'age', 'score'];
			const result = convertTsvToJson(tsv, keys);
			assert.deepStrictEqual(result, [
				{ name: 'John', age: 25, score: 100 },
				{ name: 'Jane', age: 30, score: 95 }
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
					info: { department: 'engineering', level: 'senior' }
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
				{ name: 'John', age: 25, col2: 100, col3: 'extra' }
			]);
		});
	});
});
