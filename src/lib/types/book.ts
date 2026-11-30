import type { z } from 'zod';
import type { bookInputSchema, bookSchema, storedBookSchema } from '../utils/validation.ts';

export type BookInput = z.infer<typeof bookInputSchema>;
export type Book = z.infer<typeof bookSchema>;
export type StoredBook = z.infer<typeof storedBookSchema>;

export interface PreparationBook extends Book {
	returnPrepared: boolean;
}
