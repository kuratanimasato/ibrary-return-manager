import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReceiptLine } from '../src/lib/types/receipt.ts';
import { extractReceiptTitles } from '../src/lib/utils/receipt-titles.ts';

function text(value: string): ReceiptLine {
	return { text: value };
}

function positioned(parts: [text: string, left: number][], top: number): ReceiptLine {
	const symbols = parts.flatMap(([content, left]) =>
		[...content].flatMap((character, index) =>
			character === ' '
				? []
				: [
						{
							text: character,
							bounds: { x0: left + index * 9, y0: top, x1: left + index * 9 + 8, y1: top + 18 }
						}
					]
		)
	);
	return {
		text: parts.map(([content]) => content).join(' '),
		bounds: { x0: symbols[0].bounds.x0, y0: top, x1: symbols.at(-1)!.bounds.x1, y1: top + 18 },
		symbols
	};
}

function receipt(details: ReceiptLine[], total = '計 3冊') {
	return extractReceiptTitles([
		text('大 泉 町 立 図 書 館'),
		text('利用者：000000 貸出日：26/11/23'),
		text('＝貸出＝＝＝＝資料コード＝延滞＝返却予定'),
		...details,
		text(total),
		text('=============='),
		text('TEL:0000-00-0000')
	]);
}

void test('大泉町立図書館の明細から書名を印字順に抽出する', () => {
	assert.deepEqual(
		receipt([
			text('Astroフロントエンド 130353006 26/12/08'),
			text('これからはじめるLara130353279 26/12/08'),
			text('発達障害フリーランス112051610 26/12/08')
		]),
		{
			titles: ['Astroフロントエンド', 'これからはじめるLara', '発達障害フリーランス'],
			lendingLibrary: '大泉町立図書館',
			dueDate: '2026-12-08',
			printedTotal: 3,
			incomplete: false
		}
	);
});

void test('幅や空白のゆれを判定にだけ使い、書名内の数字・英数字と空白を保持する', () => {
	assert.deepEqual(
		receipt(
			[
				text('ＥＳ６ in Action　１３０ ３５３ ００６　２６ ／ １２ ／ ０８'),
				text('第２版2026130353279 2026 / 12 / 08'),
				text('２０２６　入門112051610 26/12/08')
			],
			'合 計：３ 冊'
		).titles,
		['ＥＳ６ in Action', '第２版2026', '２０２６　入門']
	);
});

void test('別ブロックに分かれた明細を同じ行として扱う', () => {
	const lines = [
		positioned([['貸出 資料コード 返却予定', 10]], 30),
		positioned([['My Book 2', 10]], 60),
		positioned([['123456789', 270]], 61),
		positioned([['26/12/08', 410]], 62)
	];
	const result = extractReceiptTitles([
		positioned([['大泉町立図書館', 10]], 0),
		lines[3],
		lines[2],
		lines[1],
		lines[0],
		positioned([['計 1冊', 410]], 100)
	]);
	assert.deepEqual(result, {
		titles: ['My Book 2'],
		lendingLibrary: '大泉町立図書館',
		dueDate: '2026-12-08',
		printedTotal: 1,
		incomplete: false
	});
});

void test('根拠のある列位置で欠けた日付や壊れた資料コードを除外する', () => {
	const result = receipt(
		[
			positioned(
				[
					['基準の本', 10],
					['123456789', 270],
					['26/12/08', 410]
				],
				40
			),
			positioned(
				[
					['第２版', 10],
					['123456790', 270]
				],
				66
			),
			positioned(
				[
					['入門 2026', 10],
					['I234S6791', 270],
					['26/12/08', 410]
				],
				92
			),
			positioned(
				[
					['コードなし', 10],
					['26/12/08', 410]
				],
				118
			),
			positioned([['境界不明の本', 10]], 144)
		],
		'計 5冊'
	);
	assert.deepEqual(result, {
		titles: ['基準の本', '第２版', '入門 2026', 'コードなし'],
		lendingLibrary: '大泉町立図書館',
		dueDate: null,
		printedTotal: 5,
		incomplete: true
	});
});

void test('字下げされた直近の折り返しを同じ書名として扱う', () => {
	const result = receipt(
		[
			positioned([['Introduction to', 10]], 40),
			positioned(
				[
					['TypeScript', 28],
					['123456789', 270],
					['26/12/08', 410]
				],
				66
			),
			positioned(
				[
					['はじめての', 10],
					['123456790', 270],
					['26/12/08', 410]
				],
				96
			),
			positioned([['図書館', 28]], 122)
		],
		'計 2冊'
	);
	assert.deepEqual(result, {
		titles: ['Introduction to TypeScript', 'はじめての図書館'],
		lendingLibrary: '大泉町立図書館',
		dueDate: '2026-12-08',
		printedTotal: 2,
		incomplete: false
	});
});

void test('認識できなかった合計と未対応形式を区別する', () => {
	assert.deepEqual(receipt([text('書名 123456789 26/12/08')], '計 ?冊'), {
		titles: ['書名'],
		lendingLibrary: '大泉町立図書館',
		dueDate: '2026-12-08',
		printedTotal: null,
		incomplete: false
	});
	assert.deepEqual(extractReceiptTitles([text('別の図書館'), text('書名 123456789 26/12/08')]), {
		titles: [],
		lendingLibrary: null,
		dueDate: null,
		printedTotal: null,
		incomplete: false
	});
});

void test('文字座標で近接する和文の空白だけを取り除く', () => {
	const result = receipt(
		[
			positioned(
				[
					['Astro', 10],
					['フ ロント', 55],
					['実践', 153],
					['123456789', 270],
					['26/12/08', 410]
				],
				40
			)
		],
		'計 1冊'
	);
	assert.deepEqual(result.titles, ['Astroフロント 実践']);
});

void test('資料コードの欠損時も、書名末尾の9桁と電話欄に似た英語を保持する', () => {
	const result = receipt([
		positioned(
			[
				['基準の本', 10],
				['123456789', 270],
				['26/12/08', 410]
			],
			40
		),
		positioned(
			[
				['Television 123456789', 10],
				['26/12/08', 410]
			],
			66
		),
		positioned(
			[
				['第3版', 10],
				['123456780', 270],
				['26/12/08', 410]
			],
			92
		)
	]);
	assert.deepEqual(result, {
		titles: ['基準の本', 'Television 123456789', '第3版'],
		lendingLibrary: '大泉町立図書館',
		dueDate: '2026-12-08',
		printedTotal: 3,
		incomplete: false
	});
});

void test('館名または明細の見出しが誤認識されても、残った目印から書名を抽出する', () => {
	const row = 'これからはじめるLara130353279 26/12/08';
	for (const [library, heading] of [
		['大泉町立図書館', '＝貸出＝資斜コ一卜゛＝延滞＝返却予走'],
		['大泉町立図書', '＝貸出＝資料コード＝延滞＝返却予定']
	]) {
		const result = extractReceiptTitles(
			[library, '利用者： 貸出日：26/11/23', heading, row, '計 1冊'].map(text)
		);
		assert.deepEqual(result, {
			titles: ['これからはじめるLara'],
			lendingLibrary: library === '大泉町立図書館' ? library : null,
			dueDate: '2026-12-08',
			printedTotal: 1,
			incomplete: false
		});
	}
});

void test('全角や4桁の年を日付に変換し、貸出日には依存しない', () => {
	const result = receipt(
		[text('書名 123456789 ２６／１２／０８'), text('書名2 123456780 2026/12/8')],
		'計 2冊'
	);
	assert.equal(result.dueDate, '2026-12-08');
});

void test('返却予定日が異なる場合、欠ける場合、実在しない場合は共通期限を返さない', () => {
	for (const date of ['26/12/09', '', '26/02/29']) {
		const result = receipt(
			[text('書名 123456789 26/12/08'), text('書名2 123456780 ' + date)],
			'計 2冊'
		);
		assert.deepEqual(result.titles, ['書名', '書名2']);
		assert.equal(result.dueDate, null);
	}
	assert.equal(receipt([text('書名 123456789 26/12/08')], '計 2冊').dueDate, null);
});

void test('書名列より右にある合計欄の誤認識で返却期限を失わない', () => {
	const result = receipt(
		[
			positioned(
				[
					['書名', 10],
					['123456789', 270],
					['26/12/08', 410]
				],
				40
			),
			positioned([['計 aff', 380]], 66)
		],
		'=========='
	);
	assert.deepEqual(result.titles, ['書名']);
	assert.equal(result.printedTotal, null);
	assert.equal(result.dueDate, '2026-12-08');
});

void test('太田市立中央図書館の4冊と返却期限を抽出する', () => {
	const result = extractReceiptTitles(
		[
			'【貸出票】',
			'期限までに返却をお願いします',
			'〈貸出資料〉 〈返却期限〉',
			'◇ 開発系エンジニアのた／中 26/12/12',
			'◇ つくって、壊して、直／中 26/12/12',
			'◇ Ｗ ｅ ｂ技術がこれ１冊／中 26/12/12',
			'◇ プロジェクトマネジメ／中 26/12/12',
			'--------------',
			'現在貸出件数 4件',
			'太田市立中央図書館'
		].map(text)
	);
	assert.deepEqual(result, {
		titles: [
			'開発系エンジニアのた',
			'つくって、壊して、直',
			'Web技術がこれ1冊',
			'プロジェクトマネジメ'
		],
		lendingLibrary: '太田市立中央図書館',
		dueDate: '2026-12-12',
		printedTotal: 4,
		incomplete: false
	});
});

void test('太田の形式を利用者が指定した場合は読み取れた明細から解析する', () => {
	const lines = [text('◇ C#入門／中 26/12/12')];
	assert.deepEqual(extractReceiptTitles(lines).titles, []);
	assert.deepEqual(extractReceiptTitles(lines, 'ota').titles, ['C#入門']);
});
