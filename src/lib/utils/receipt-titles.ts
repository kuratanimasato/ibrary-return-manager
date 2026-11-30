import type { ReceiptExtraction, ReceiptFormat, ReceiptLine } from '../types/receipt.ts';
import { parseOizumiReceipt } from './receipt-oizumi.ts';
import { parseOtaReceipt } from './receipt-ota.ts';
import { forMatching, textRows } from './receipt-rows.ts';

export function extractReceiptTitles(
	lines: readonly ReceiptLine[],
	format: ReceiptFormat = 'auto'
): ReceiptExtraction {
	const rows = textRows(lines);
	const labels = rows.map(({ text }) => forMatching(text).replace(/\s/g, ''));
	if (format === 'oizumi') return parseOizumiReceipt(rows, labels, true);
	if (format === 'ota') return parseOtaReceipt(rows, labels, true);

	const oizumi = parseOizumiReceipt(rows, labels);
	const ota = parseOtaReceipt(rows, labels);
	if ((oizumi.lendingLibrary && ota.lendingLibrary) || (oizumi.titles.length && ota.titles.length))
		return {
			titles: [],
			lendingLibrary: null,
			dueDate: null,
			printedTotal: null,
			incomplete: false
		};
	return ota.titles.length || ota.lendingLibrary ? ota : oizumi;
}
