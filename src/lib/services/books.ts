import type { Book, BookInput } from '../types/book.ts';
import { validDate } from '../utils/validation.ts';

export function newDraft(book?: Book): BookInput {
	return {
		title: book?.title ?? '',
		lendingLibrary: book?.lendingLibrary ?? '',
		owningLibrary: book?.owningLibrary ?? '',
		dueDate: book?.dueDate ?? '',
		returnTo: book?.returnTo ?? '',
		returnConfirmed: book?.returnConfirmed ?? false
	};
}

export function makeBook(input: BookInput, previous?: Book): Book {
	const title = input.title.trim();
	const lendingLibrary = input.lendingLibrary.trim();
	const returnTo = input.returnTo.trim();
	if (!title || !lendingLibrary || !validDate(input.dueDate)) {
		throw new Error('書名・貸出館・有効な返却期限を入力してください。');
	}
	return {
		id: previous?.id ?? crypto.randomUUID(),
		returned: previous?.returned ?? false,
		title,
		lendingLibrary,
		returnTo,
		owningLibrary: input.owningLibrary.trim(),
		dueDate: input.dueDate,
		returnConfirmed: returnTo !== '' && input.returnConfirmed
	};
}
