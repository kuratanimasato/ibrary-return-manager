import type { ReceiptBounds, ReceiptExtraction, ReceiptLine } from '../types/receipt.ts';
import {
	commonDueDate,
	dateAtEnd,
	forMatching,
	height,
	parseDueDate,
	symbolOffsets,
	titleText
} from './receipt-rows.ts';

const codeAtEnd = /\d(?: *\d){8}\s*$/;
const totalLine = /^\s*(?:合\s*)?計\s*:?\s*(\d(?: *\d)*)\s*[冊册]\s*$/;
const japanese = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]$/u;

function detail(line: ReceiptLine) {
	const text = forMatching(line.text);
	const date = dateAtEnd.exec(text);
	const code = codeAtEnd.exec(date ? text.slice(0, date.index) : text);
	const symbols = symbolOffsets(line);
	return { line, date, code, symbols };
}

type Detail = ReturnType<typeof detail>;

function column(details: Detail[], field: 'code' | 'date') {
	const positions = details
		.flatMap(({ code, date, symbols }) => {
			const match = field === 'code' ? code : date;
			const start = code && date && match ? symbols.get(match.index) : undefined;
			return start ? [start.x0] : [];
		})
		.sort((a, b) => a - b);
	return positions[Math.floor(positions.length / 2)] as number | undefined;
}

function titleEnd(
	{ line, date, code, symbols }: Detail,
	codeColumn: number | undefined,
	dateColumn: number | undefined
): number | undefined {
	const codeStart = code && symbols.get(code.index);
	if (codeColumn === undefined || !line.bounds || !symbols.size) {
		if (code && (date || /\s$/.test(line.text.slice(0, code.index)))) return code.index;
		return;
	}

	const tolerance = height(line.bounds) * 0.65;
	if (code && codeStart) {
		const digitTolerance = Math.min(tolerance, Math.max(2, (codeStart.x1 - codeStart.x0) * 0.85));
		if (Math.abs(codeStart.x0 - codeColumn) <= digitTolerance) return code.index;
	}

	// Recover a damaged code only if its position and the gap after the title agree.
	const positions = [...symbols];
	const boundary = positions.find(([index, bounds], position) => {
		const previous = positions[position - 1]?.[1];
		return (
			previous &&
			Math.abs(bounds.x0 - codeColumn) <= tolerance &&
			previous.x1 <= codeColumn &&
			bounds.x0 - previous.x1 >= tolerance * 0.45 &&
			/^[\dA-Za-z?]/.test(forMatching(line.text.slice(index)))
		);
	});
	if (boundary) return boundary[0];

	const dateStart = date && symbols.get(date.index);
	if (
		date &&
		dateStart &&
		dateColumn !== undefined &&
		Math.abs(dateStart.x0 - dateColumn) <= tolerance &&
		positions.every(([index, bounds]) => index >= date.index || bounds.x1 < codeColumn)
	) {
		return date.index;
	}
}

function nearby(upper: ReceiptBounds, lower: ReceiptBounds) {
	return lower.y0 >= upper.y0 && lower.y0 - upper.y1 <= Math.max(height(upper), height(lower));
}

export function parseOizumiReceipt(
	rows: readonly ReceiptLine[],
	labels: readonly string[],
	forced = false
): ReceiptExtraction {
	const library = labels.findIndex((label) => /大泉町立図[書害]館/.test(label));
	const lendingLibrary = library >= 0 ? '大泉町立図書館' : null;
	let heading = labels.findIndex(
		(label, index) =>
			index > library && /資料[コ口][ー一ｰ][ド卜]/.test(label) && /貸出|返却予定|延滞/.test(label)
	);
	if (heading < 0) {
		// A recognized library name and a complete detail row can locate the section
		// when OCR loses the printed column labels.
		const firstDetail = rows.findIndex((line, index) => {
			if (
				(!forced && library < 0) ||
				index <= library ||
				/^(?:利用者|貸出日|(?:合)?計)/.test(labels[index])
			)
				return false;
			const { code, date } = detail(line);
			return date && code && line.text.slice(0, code.index).trim();
		});
		if (firstDetail < 0)
			return { titles: [], lendingLibrary, dueDate: null, printedTotal: null, incomplete: false };
		heading = firstDetail - 1;
	}

	const footer = labels.findIndex(
		(label, index) =>
			index > heading &&
			(totalLine.test(label) ||
				/^(?:[=:─━―-]{4,}$|(?:TEL|電話(?:番号)?):|TEL\(?\d{2,5}\)?-\d{1,4}-\d{3,4}$|(?:合)?計:?[\d?]+[冊册]$)/i.test(
					label
				))
	);
	const total = footer < 0 ? null : totalLine.exec(labels[footer]);
	const details = rows.slice(heading + 1, footer < 0 ? undefined : footer).map(detail);
	if (!forced && library < 0 && (!total || !details.some(({ date, code }) => date && code)))
		return { titles: [], lendingLibrary, dueDate: null, printedTotal: null, incomplete: false };

	const codeColumn = column(details, 'code');
	const dateColumn = column(details, 'date');
	const parsed = details.map((row) => {
		const end = titleEnd(row, codeColumn, dateColumn);
		return {
			title: titleText(row.line.text.slice(0, end), row.symbols),
			complete: end !== undefined,
			dueDate:
				end !== undefined && row.date && end <= row.date.index ? parseDueDate(row.date[0]) : null
		};
	});

	const titles: string[] = [];
	let incomplete = false;
	for (let index = 0; index < parsed.length; index++) {
		const item = parsed[index];
		if (item.complete) {
			if (item.title) titles.push(item.title);
			else incomplete = true;
			continue;
		}
		const row = details[index];
		const bounds = row.line.bounds;
		// A footer fragment entirely to the right of the title column cannot be a title.
		if (bounds && codeColumn !== undefined && bounds.x0 >= codeColumn && !row.code && !row.date)
			continue;
		const previous = details[index - 1]?.line.bounds;
		const next = details[index + 1]?.line.bounds;
		const plainTitle =
			item.title &&
			!row.code &&
			!row.date &&
			(codeColumn === undefined || (bounds && bounds.x1 < codeColumn));
		if (
			plainTitle &&
			bounds &&
			next &&
			parsed[index + 1]?.complete &&
			parsed[index + 1].title &&
			next.x0 - bounds.x0 > height(bounds) * 0.45 &&
			nearby(bounds, next)
		) {
			titles.push(joinTitle(item.title, parsed[index + 1].title));
			index++;
			continue;
		}
		if (
			plainTitle &&
			bounds &&
			previous &&
			parsed[index - 1]?.complete &&
			titles.length &&
			bounds.x0 - previous.x0 > height(bounds) * 0.45 &&
			nearby(previous, bounds)
		) {
			titles[titles.length - 1] = joinTitle(titles[titles.length - 1], item.title);
			continue;
		}
		incomplete = true;
	}
	const printedTotal = total ? Number(total[1]) : null;
	const dates = parsed.filter(({ complete }) => complete).map(({ dueDate }) => dueDate);
	const dueDate = commonDueDate(titles, dates, printedTotal, incomplete);
	return { titles, lendingLibrary, dueDate, printedTotal, incomplete };
}

function joinTitle(first: string, second: string) {
	return (
		first + (japanese.test(first.at(-1) ?? '') || japanese.test(second[0]) ? '' : ' ') + second
	);
}
