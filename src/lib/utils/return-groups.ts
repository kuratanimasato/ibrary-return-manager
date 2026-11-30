import type { Book } from '../types/book.ts';

interface ReturnGroup<T extends Book> {
	destination: string | null;
	books: T[];
}

export function confirmedReturnDestination(book: Book): string | null {
	return !book.returned && book.returnConfirmed ? book.returnTo.trim() || null : null;
}

export function groupActiveBooks<T extends Book>(books: readonly T[]): ReturnGroup<T>[] {
	const confirmed = new Map<string, ReturnGroup<T>>();
	const unconfirmed: ReturnGroup<T> = { destination: null, books: [] };

	for (const book of books) {
		if (book.returned) continue;
		const destination = confirmedReturnDestination(book);
		if (!destination) {
			unconfirmed.books.push(book);
			continue;
		}

		let group = confirmed.get(destination);
		if (!group) {
			group = { destination, books: [] };
			confirmed.set(destination, group);
		}
		group.books.push(book);
	}

	const groups = [...confirmed.entries()]
		.sort(([first], [second]) => first.localeCompare(second, 'ja'))
		.map(([, group]) => group);
	if (unconfirmed.books.length) groups.push(unconfirmed);

	for (const group of groups) {
		group.books.sort((first, second) => first.dueDate.localeCompare(second.dueDate));
	}
	return groups;
}
