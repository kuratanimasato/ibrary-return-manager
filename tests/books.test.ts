import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBook, newDraft } from '../src/lib/services/books.ts';
import { parseLegacyBooks } from '../src/lib/utils/validation.ts';

const draft = { ...newDraft(), title: ' 本 ', lendingLibrary: '貸出館', dueDate: '2028-02-29' };

await test('任意項目を空欄で登録でき、返却先が空なら未確認になる', () => {
	const book = makeBook({ ...draft, returnTo: ' ', returnConfirmed: true });
	assert.equal(book.title, '本');
	assert.equal(book.owningLibrary, '');
	assert.equal(book.returnTo, '');
	assert.equal(book.returnConfirmed, false);
});

await test('必須項目と日付の検証', () => {
	for (const change of [
		{ title: ' ' },
		{ lendingLibrary: '' },
		{ dueDate: '2027-02-29' },
		{ dueDate: '' }
	]) {
		assert.throws(() => makeBook({ ...draft, ...change }));
	}
});

await test('書名だけの編集ではID、返却状態、三館と確認状態を保持する', () => {
	const input = { ...draft, owningLibrary: '所蔵館', returnTo: '返却先', returnConfirmed: true };
	const book = { ...makeBook(input), returned: true };
	assert.deepEqual(makeBook({ ...newDraft(book), title: '改題' }, book), {
		...book,
		title: '改題'
	});
});

await test('旧データの保存順と状態を復元し、IndexedDB用の項目は元データから採用しない', () => {
	const first = { ...makeBook(draft), returned: true };
	const second = makeBook({ ...draft, returnTo: '返却先', returnConfirmed: true });
	assert.deepEqual(parseLegacyBooks(null), []);
	assert.deepEqual(
		parseLegacyBooks(JSON.stringify([{ ...first, sequence: 99, loanStatus: 0 }, second])),
		[first, second]
	);
});

await test('壊れたレコードや重複IDは移行前に拒否する', () => {
	const book = makeBook(draft);
	for (const raw of [
		'broken',
		'{}',
		'[null]',
		JSON.stringify([book, book]),
		JSON.stringify([{ ...book, returnConfirmed: true }])
	]) {
		assert.throws(() => parseLegacyBooks(raw));
	}
});
