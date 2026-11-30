import type { Book, BookInput } from '../types/book.ts';
import { validateBookInput } from '../utils/validation.ts';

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
	const result = validateBookInput(input, previous);
	if (!result.success) {
		throw new Error(result.error.issues[0].message);
	}
	const draft = result.data;
	const returnTo = draft.returnTo.trim();
	return {
		id: previous?.id ?? crypto.randomUUID(),
		returned: previous?.returned ?? false,
		title: draft.title.trim(),
		lendingLibrary: draft.lendingLibrary.trim(),
		returnTo,
		owningLibrary: draft.owningLibrary.trim(),
		dueDate: draft.dueDate,
		returnConfirmed: returnTo !== '' && draft.returnConfirmed
	};
}
