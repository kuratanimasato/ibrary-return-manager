export interface BookInput {
	title: string;
	lendingLibrary: string;
	owningLibrary: string;
	returnTo: string;
	dueDate: string;
	returnConfirmed: boolean;
}

export interface Book extends BookInput {
	id: string;
	returned: boolean;
}

export interface PreparationBook extends Book {
	returnPrepared: boolean;
}
