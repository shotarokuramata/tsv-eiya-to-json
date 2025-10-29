/**
 * TSV↔JSON変換ロジック
 * extension.tsから抽出（動作は完全に同一）
 */

/**
 * TSVコンテンツをJSON配列に変換
 * @param tsvContent TSVファイルの内容
 * @param columnKeys 列のキー名配列（省略時はcol0, col1...）
 * @returns JSON配列
 */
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

/**
 * JSON配列がスペース付きフォーマットかどうかを検出
 * @param tsvContent TSVファイルの内容
 * @returns スペース付きフォーマットの場合true
 */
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

/**
 * JSON配列をTSV形式に変換
 * @param jsonData JSON配列
 * @param originalColumnOrder 元の列順序
 * @returns TSV文字列
 */
export function convertJsonToTsv(jsonData: any[], originalColumnOrder: string[]): string {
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
