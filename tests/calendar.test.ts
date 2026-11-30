import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthCells, shiftMonth, todayInTokyo } from '../src/lib/utils/calendar.ts';

await test('月初の曜日と月末に合わせて28〜31日分のセルを作る', () => {
	for (const [month, leading, days] of [
		['2026-02', 0, 28],
		['2028-02', 2, 29],
		['2028-04', 6, 30],
		['2028-12', 5, 31],
		['2100-02', 1, 28]
	] as const) {
		const cells = monthCells(month);
		assert.deepEqual(
			cells.slice(0, leading),
			Array.from({ length: leading }, () => null)
		);
		assert.equal(cells[leading], month + '-01');
		assert.equal(cells.at(-1), month + '-' + days);
		assert.equal(cells.length, leading + days);
	}
});

await test('年の境界を越えて移動し、保存形式の年の範囲を守る', () => {
	assert.equal(shiftMonth('2028-12', 1), '2029-01');
	assert.equal(shiftMonth('2029-01', -1), '2028-12');
	assert.equal(shiftMonth('0000-01', -1), '0000-01');
	assert.equal(shiftMonth('9999-12', 1), '9999-12');
	assert.equal(monthCells('9999-12').at(-1), '9999-12-31');
});

await test('UTCの15時に日本時間の日付が切り替わる', () => {
	assert.equal(todayInTokyo(new Date('2028-02-28T14:59:59Z')), '2028-02-28');
	assert.equal(todayInTokyo(new Date('2028-02-28T15:00:00Z')), '2028-02-29');
	assert.equal(todayInTokyo(new Date('2028-12-31T15:00:00Z')), '2029-01-01');
});
