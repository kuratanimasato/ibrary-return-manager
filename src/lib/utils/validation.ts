import * as z from 'zod';
import type { Book } from '../types/book.ts';

z.config({ jitless: true });

export const TITLE_LIMIT = 300;
export const LIBRARY_LIMIT = 200;
const invalidRecord = '保存データの形式が正しくありません。';

function validDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(value + 'T00:00:00Z');
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const inputFields = {
	title: z
		.string('書名を文字で入力してください。')
		.refine((value) => value.trim() !== '', '書名を入力してください。'),
	lendingLibrary: z
		.string('貸出館を文字で入力してください。')
		.refine((value) => value.trim() !== '', '貸出館を入力してください。'),
	owningLibrary: z.string('所蔵館を文字で入力してください。'),
	returnTo: z.string('返却先を文字で入力してください。'),
	dueDate: z
		.string('有効な返却期限を入力してください。')
		.refine(validDate, '有効な返却期限を入力してください。'),
	returnConfirmed: z.boolean('返却先の確認状態が正しくありません。')
};

const textLimits = {
	title: { label: '書名', length: TITLE_LIMIT },
	lendingLibrary: { label: '貸出館', length: LIBRARY_LIMIT },
	owningLibrary: { label: '所蔵館', length: LIBRARY_LIMIT },
	returnTo: { label: '返却先', length: LIBRARY_LIMIT }
} as const;
const textFields = ['title', 'lendingLibrary', 'owningLibrary', 'returnTo'] as const;

function inputSchema(previous?: Book) {
	return z.object(inputFields).superRefine((input, context) => {
		for (const field of textFields) {
			const { label, length } = textLimits[field];
			if (input[field].length > length && input[field] !== previous?.[field]) {
				context.addIssue({
					code: 'custom',
					path: [field],
					message: `${label}は${length}文字以内で入力してください。`
				});
			}
		}
	});
}

export const bookInputSchema = inputSchema();

export function validateBookInput(input: unknown, previous?: Book) {
	return (previous ? inputSchema(previous) : bookInputSchema).safeParse(input);
}

const bookFieldsSchema = z.object({
	...inputFields,
	id: z.string(invalidRecord).refine((id) => id.trim() !== '', invalidRecord),
	returned: z.boolean(invalidRecord)
});

function confirmationIsConsistent(book: { returnConfirmed: boolean; returnTo: string }) {
	return !book.returnConfirmed || book.returnTo.trim() !== '';
}

export const bookSchema = bookFieldsSchema.refine(confirmationIsConsistent, {
	path: ['returnConfirmed'],
	error: '返却先が空欄の書籍は確認済みにできません。'
});

export const storedBookSchema = bookSchema
	.safeExtend({
		sequence: z
			.number(invalidRecord)
			.refine((value) => Number.isInteger(value) && value > 0, invalidRecord),
		loanStatus: z.union([z.literal(0), z.literal(1)], invalidRecord),
		returnPrepared: z.boolean(invalidRecord).optional()
	})
	.refine((book) => book.loanStatus === Number(book.returned), invalidRecord)
	.refine((book) => {
		if (!Object.hasOwn(book, 'returnPrepared')) return true;
		return (
			book.returnPrepared === false ||
			(book.returnPrepared === true && !book.returned && book.returnConfirmed)
		);
	}, invalidRecord);

export function bookFields(book: Book): Book {
	const { id, title, lendingLibrary, owningLibrary, returnTo, dueDate, returnConfirmed, returned } =
		book;
	return { id, title, lendingLibrary, owningLibrary, returnTo, dueDate, returnConfirmed, returned };
}

const legacyBooksSchema = z.array(bookSchema);

export function parseLegacyBooks(raw: string | null): Book[] {
	if (raw === null) return [];
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (cause) {
		throw new Error(invalidRecord, { cause });
	}
	const result = legacyBooksSchema.safeParse(data);
	if (!result.success || new Set(result.data.map((book) => book.id)).size !== result.data.length) {
		throw new Error(invalidRecord);
	}
	return result.data;
}
