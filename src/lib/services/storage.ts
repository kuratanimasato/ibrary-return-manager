import Dexie, { type Table } from 'dexie';
import type { Book } from '../types/book.ts';
import { bookFields, isBook, parseLegacyBooks } from '../utils/validation.ts';

const LEGACY_KEY = 'library-return-manager-svelte.v1';
const DATABASE = 'library-return-manager-svelte';
const STORE = 'books';
const STATUS_INDEX = '[loanStatus+sequence]';
export const PAGE_SIZE = 20;

type StoredBook = Book & { sequence: number; loanStatus: number };
type NewStoredBook = Omit<StoredBook, 'sequence'>;

export interface BookPage {
	books: Book[];
	next: number | null;
}

export class BookConflict extends Error {}

export class BookDatabase extends Dexie {
	declare books: Table<StoredBook, number, NewStoredBook>;

	constructor() {
		super(DATABASE, {
			autoOpen: false,
			indexedDB: window.indexedDB,
			IDBKeyRange: window.IDBKeyRange
		});
		// Dexie multiplies the version by ten. Keep the existing native version 1.
		this.version(0.1).stores({ [STORE]: '++sequence, &id, ' + STATUS_INDEX });
		this.on('populate', (transaction) => {
			const legacy = parseLegacyBooks(window.localStorage.getItem(LEGACY_KEY));
			return transaction
				.table<StoredBook, number, NewStoredBook>(STORE)
				.bulkAdd(legacy.map(withStatus));
		});
	}
}

export async function openBooks(onVersionChange: () => void): Promise<BookDatabase> {
	const db = new BookDatabase();
	let blocked = false;
	db.on('blocked', () => {
		blocked = true;
		db.close();
	});
	db.on('versionchange', () => {
		db.close();
		onVersionChange();
		return false;
	});
	try {
		await db.open();
		return db;
	} catch (error) {
		db.close();
		if (blocked) {
			throw new Error(
				'別のタブでデータベースが使用されています。そのタブを閉じて再読み込みしてください。',
				{ cause: error }
			);
		}
		throw error;
	}
}

function withStatus<T extends Book>(book: T): T & { loanStatus: number } {
	return { ...book, loanStatus: Number(book.returned) };
}

function storedBook(value: unknown): StoredBook {
	if (
		isBook(value) &&
		'sequence' in value &&
		typeof value.sequence === 'number' &&
		Number.isInteger(value.sequence) &&
		value.sequence > 0 &&
		'loanStatus' in value &&
		value.loanStatus === Number(value.returned)
	) {
		return { ...bookFields(value), sequence: value.sequence, loanStatus: value.loanStatus };
	}
	throw new Error('保存データの形式が正しくありません。');
}

function byStatus(db: BookDatabase, returned: boolean, after = 0) {
	const status = Number(returned);
	return db.books.where(STATUS_INDEX).between([status, after], [status, Infinity], false, true);
}

async function readPage(db: BookDatabase, returned: boolean, after: number): Promise<BookPage> {
	const values = await byStatus(db, returned, after)
		.limit(PAGE_SIZE + 1)
		.toArray();
	const records = values.map(storedBook);
	const next = records.length > PAGE_SIZE ? records[PAGE_SIZE - 1].sequence : null;
	return { books: records.slice(0, PAGE_SIZE).map(bookFields), next };
}

export function loadPage(db: BookDatabase, returned: boolean, after: number): Promise<BookPage> {
	return db.transaction('r', db.books, () => readPage(db, returned, after));
}

export function loadOverview(db: BookDatabase, activeAfter: number, returnedAfter: number) {
	return db.transaction('r', db.books, async () => {
		const [active, returned, activeCount, returnedCount, total] = await Promise.all([
			readPage(db, false, activeAfter),
			readPage(db, true, returnedAfter),
			byStatus(db, false).count(),
			byStatus(db, true).count(),
			db.books.count()
		]);
		if (total !== activeCount + returnedCount)
			throw new Error('貸出状態が不正な保存データがあります。');
		return { active, returned, activeCount, returnedCount };
	});
}

export function addBook(db: BookDatabase, book: Book): Promise<void> {
	return db.transaction('rw', db.books, async () => {
		await db.books.add(withStatus(book));
	});
}

type BookChange = { kind: 'edit'; book: Book } | { kind: 'return' } | { kind: 'delete' };

export function changeBook(db: BookDatabase, previous: Book, change: BookChange): Promise<void> {
	return db.transaction('rw', db.books, async () => {
		const value = await db.books.where('id').equals(previous.id).first();
		if (value === undefined) throw new BookConflict('別のタブで書籍が削除されました。');
		const current = storedBook(value);
		if (
			change.kind !== 'return' &&
			(Object.keys(previous) as (keyof Book)[]).some((key) => previous[key] !== current[key])
		) {
			throw new BookConflict(
				'別のタブで書籍が変更されました。最新の一覧から対象を確認してください。'
			);
		}
		if (change.kind === 'delete') {
			await db.books.delete(current.sequence);
		} else {
			const updated = change.kind === 'edit' ? change.book : { ...current, returned: true };
			await db.books.put(withStatus({ ...updated, sequence: current.sequence }));
		}
	});
}

export function loadActiveBooks(db: BookDatabase): Promise<Book[]> {
	return db.transaction('r', db.books, async () => {
		const records = await byStatus(db, false).toArray();
		const returnedCount = await byStatus(db, true).count();
		if ((await db.books.count()) !== records.length + returnedCount)
			throw new Error('貸出状態が不正な保存データがあります。');
		return records.map(storedBook).map(bookFields);
	});
}
