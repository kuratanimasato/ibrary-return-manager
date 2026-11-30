import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBook, newDraft } from '../src/lib/services/books.ts';
import {
	bookSchema,
	parseLegacyBooks,
	storedBookSchema,
	validateBookInput
} from '../src/lib/utils/validation.ts';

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

await test('入力上限はHTMLと同じ長さで数え、保存済みの長い値を変更せずに編集できる', () => {
	const boundary = { ...draft, title: '📖'.repeat(150), owningLibrary: '館'.repeat(200) };
	assert.equal(validateBookInput(boundary).success, true);
	assert.equal(validateBookInput({ ...boundary, title: boundary.title + '本' }).success, false);
	assert.equal(
		validateBookInput({ ...boundary, owningLibrary: boundary.owningLibrary + '館' }).success,
		false
	);

	const existing = { ...makeBook(draft), id: 'legacy-id', title: '本'.repeat(301) };
	assert.deepEqual(parseLegacyBooks(JSON.stringify([existing])), [existing]);
	assert.equal(
		makeBook({ ...newDraft(existing), dueDate: '2028-03-01' }, existing).title,
		existing.title
	);
	assert.throws(() => makeBook({ ...newDraft(existing), title: existing.title + '本' }, existing));
});

await test('入力・保存レコードの型、日付、確認状態、内部項目を検証する', () => {
	for (const change of [
		{ title: 10 },
		{ owningLibrary: null },
		{ returnConfirmed: 'true' },
		{ dueDate: '2028-2-29' },
		{ dueDate: '2028-04-31' },
		{ dueDate: '1900-02-29' }
	]) {
		assert.equal(validateBookInput({ ...draft, ...change }).success, false);
	}
	assert.equal(validateBookInput({ ...draft, dueDate: '2000-02-29' }).success, true);
	const book = makeBook(draft);
	assert.equal(bookSchema.safeParse({ ...book, returnConfirmed: true }).success, false);
	const saved = { ...book, sequence: 1, loanStatus: 0 };
	assert.equal(storedBookSchema.safeParse(saved).success, true);
	for (const change of [
		{ sequence: 0 },
		{ sequence: 1.5 },
		{ loanStatus: '0' },
		{ loanStatus: 1 },
		{ returnConfirmed: true, returnTo: '　' },
		{ returnPrepared: undefined },
		{ returnPrepared: true },
		{
			returned: true,
			loanStatus: 1,
			returnTo: '返却先',
			returnConfirmed: true,
			returnPrepared: true
		}
	]) {
		assert.equal(storedBookSchema.safeParse({ ...saved, ...change }).success, false);
	}
	assert.equal(
		storedBookSchema.safeParse({
			...saved,
			returnTo: '返却先',
			returnConfirmed: true,
			returnPrepared: true
		}).success,
		true
	);
});
