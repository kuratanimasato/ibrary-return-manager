import type { ReceiptExtraction, ReceiptLine } from '../types/receipt.ts';
import {
	commonDueDate,
	dateAtEnd,
	forMatching,
	height,
	parseDueDate,
	symbolOffsets,
	titleText
} from './receipt-rows.ts';

const libraryName = /太田市立中央図[書害]館/;
const totalPattern = /^現在貸出件数:?(\d+)件$/;
const rowMarker = /^\s*[◇◆◊□]\s*/;
const branchMarker = /\s*\/\s*中\s*$/;

export function parseOtaReceipt(
	rows: readonly ReceiptLine[],
	labels: readonly string[],
	forced = false
): ReceiptExtraction {
	const knownLibrary = labels.some((label) => libraryName.test(label));
	const lendingLibrary = knownLibrary ? '太田市立中央図書館' : null;
	const heading = labels.findIndex(
		(label, index) =>
			label.includes('貸出資料') &&
			(label.includes('返却期限') || /^[<>]*返却期限[<>]*$/.test(labels[index + 1] ?? ''))
	);
	const firstDetail = rows.findIndex(({ text }) => {
		const normalized = forMatching(text);
		const date = dateAtEnd.exec(normalized);
		return date && (rowMarker.test(text) || branchMarker.test(normalized.slice(0, date.index)));
	});
	const totalIndex = labels.findIndex(
		(label, index) => index > heading && totalPattern.test(label)
	);
	const total = totalPattern.exec(labels[totalIndex] ?? '');
	const printedTotal = total ? Number(total[1]) : null;
	const titles: string[] = [];
	const dates: (string | null)[] = [];
	let incomplete = false;
	const hasDetailAndTotal = firstDetail >= 0 && printedTotal !== null;
	if (
		!forced &&
		!((knownLibrary && (heading >= 0 || hasDetailAndTotal)) || (heading >= 0 && hasDetailAndTotal))
	)
		return { titles, lendingLibrary, dueDate: null, printedTotal: null, incomplete };
	const start = heading >= 0 ? heading + 1 : firstDetail;
	if (start < 0) return { titles, lendingLibrary, dueDate: null, printedTotal, incomplete };
	const boundary = labels.findIndex(
		(label, index) =>
			index >= start &&
			(label.startsWith('現在貸出件数') || /^[-─━―=]{4,}$/.test(label) || libraryName.test(label))
	);
	for (const line of rows.slice(start, boundary < 0 ? undefined : boundary)) {
		const normalized = forMatching(line.text);
		if (/^[<>]*返却期限[<>]*$/.test(normalized.replace(/\s/g, ''))) continue;
		const date = dateAtEnd.exec(normalized);
		const marker = rowMarker.exec(normalized);
		const branch = branchMarker.exec(normalized.slice(0, date?.index));
		if ((!marker && !branch) || (!date && !branch)) {
			incomplete = true;
			continue;
		}
		const end = branch?.index ?? date?.index;
		const symbols = symbolOffsets(line);
		let titleStart = marker?.[0].length ?? 0;
		const titleColumn = rows[heading]?.bounds?.x0;
		if (!marker && titleColumn !== undefined && line.bounds) {
			const tolerance = height(line.bounds) * 0.5;
			const positions = [...symbols];
			const afterMarker = positions.find(([index, bounds], position) => {
				const before = positions[position - 1]?.[1];
				return (
					before &&
					index < (end ?? 0) &&
					position <= 3 &&
					before.x1 < titleColumn - tolerance * 0.35 &&
					bounds.x0 >= titleColumn - tolerance &&
					bounds.x0 - before.x1 >= tolerance * 0.35
				);
			});
			if (afterMarker) titleStart = afterMarker[0];
		}
		const title = titleText(line.text.slice(0, end), symbols, titleStart)
			.replace(/[Ａ-Ｚａ-ｚ０-９]/g, forMatching)
			.replace(/ +(?=[、。])/g, '')
			.replace(/^([A-Za-z](?: [A-Za-z])+) *(?=\p{Script=Han})/u, (_, letters: string) =>
				letters.replaceAll(' ', '')
			)
			.replace(/ *(\d+) *(?=冊)/g, '$1');
		if (!title) {
			incomplete = true;
			continue;
		}
		titles.push(title);
		dates.push(parseDueDate(date?.[0]));
	}
	return {
		titles,
		lendingLibrary,
		dueDate: commonDueDate(titles, dates, printedTotal, incomplete),
		printedTotal,
		incomplete
	};
}
