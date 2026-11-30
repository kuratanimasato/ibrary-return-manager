export type ReceiptBounds = {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
};

export type ReceiptLine = {
	text: string;
	bounds?: ReceiptBounds;
	symbols?: { text: string; bounds: ReceiptBounds }[];
};

export type ReceiptMessage =
	| { kind: 'progress'; progress: number }
	| { kind: 'error'; stage: 'initialization' | 'recognition' }
	| { kind: 'result'; lines: ReceiptLine[] };

export type ReceiptImport = {
	titles: string[];
	lendingLibrary: string | null;
	dueDate: string | null;
};

export type ReceiptFormat = 'auto' | 'oizumi' | 'ota';

export type ReceiptExtraction = ReceiptImport & {
	printedTotal: number | null;
	incomplete: boolean;
};

export type ReceiptRequest = {
	image: File | Blob;
	psm: '6' | '11';
};
