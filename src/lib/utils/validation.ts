import type { Book } from '../types/book.ts';

export function validDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(value + 'T00:00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isBook(value: unknown): value is Book {
	if (!value || typeof value !== 'object') return false;
	const b = value as Record<string, unknown>;
	return (
		typeof b.id === 'string' &&
		b.id.trim() !== '' &&
		typeof b.title === 'string' &&
		b.title.trim() !== '' &&
		typeof b.lendingLibrary === 'string' &&
		b.lendingLibrary.trim() !== '' &&
		typeof b.owningLibrary === 'string' &&
		typeof b.returnTo === 'string' &&
		typeof b.dueDate === 'string' &&
		validDate(b.dueDate) &&
		typeof b.returned === 'boolean' &&
		typeof b.returnConfirmed === 'boolean' &&
		(!b.returnConfirmed || b.returnTo.trim() !== '')
	);
}

export function bookFields(book: Book): Book {
	const { id, title, lendingLibrary, owningLibrary, returnTo, dueDate, returnConfirmed, returned } =
		book;
	return { id, title, lendingLibrary, owningLibrary, returnTo, dueDate, returnConfirmed, returned };
}

export function parseLegacyBooks(raw: string | null): Book[] {
	if (raw === null) return [];
	const data: unknown = JSON.parse(raw);
	if (
		!Array.isArray(data) ||
		!data.every(isBook) ||
		new Set(data.map((book) => book.id)).size !== data.length
	) {
		throw new Error('保存データの形式が正しくありません。');
	}
	return data.map(bookFields);
}
