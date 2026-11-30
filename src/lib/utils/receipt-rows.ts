import type { ReceiptBounds, ReceiptLine } from '../types/receipt.ts';

export const dateAtEnd = /(?<!\d)(?:\d{4}|\d{2}) *[/.-] *\d(?: *\d)? *[/.-] *\d(?: *\d)?\s*$/;
const japanese = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々]$/u;

export function forMatching(text: string) {
	// Keep indices aligned with the original text when slicing out the title.
	return text
		.replace(/[！-～]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0xfee0))
		.replace(/[\t\u3000\u00a0]/g, ' ');
}

export function height(bounds: ReceiptBounds) {
	return bounds.y1 - bounds.y0;
}

export function textRows(lines: readonly ReceiptLine[]): ReceiptLine[] {
	if (lines.some((line) => !line.bounds)) return [...lines];
	const rows: ReceiptLine[] = [];
	for (const line of [...lines].sort((a, b) => a.bounds!.y0 - b.bounds!.y0)) {
		const bounds = line.bounds!;
		const previous = rows.at(-1);
		const other = previous?.bounds;
		if (
			!other ||
			!previous ||
			Math.min(bounds.y1, other.y1) - Math.max(bounds.y0, other.y0) <
				Math.min(height(bounds), height(other)) * 0.55 ||
			(bounds.x0 < other.x1 && bounds.x1 > other.x0)
		) {
			rows.push(line);
			continue;
		}
		const [left, right] = bounds.x0 < other.x0 ? [line, previous] : [previous, line];
		rows[rows.length - 1] = {
			text: left.text + ' ' + right.text,
			bounds: {
				x0: left.bounds!.x0,
				y0: Math.min(bounds.y0, other.y0),
				x1: right.bounds!.x1,
				y1: Math.max(bounds.y1, other.y1)
			},
			symbols: [...(left.symbols ?? []), ...(right.symbols ?? [])]
		};
	}
	return rows;
}

export function symbolOffsets(line: ReceiptLine) {
	const characters = [...line.text.matchAll(/\S/gu)];
	const symbols = line.symbols ?? [];
	if (
		characters.length !== symbols.length ||
		characters.some(([character], index) => character !== symbols[index].text)
	)
		return new Map<number, ReceiptBounds>();
	return new Map(characters.map(({ index }, position) => [index, symbols[position].bounds]));
}

export function titleText(text: string, symbols: Map<number, ReceiptBounds>, start = 0) {
	return text
		.slice(start)
		.replace(/(?<=\S) (?=\S)/gu, (space: string, offset: number) => {
			const index = offset + start;
			const left = text[index - 1];
			const right = text[index + 1];
			const before = symbols.get(index - 1);
			const after = symbols.get(index + 1);
			if (
				(!japanese.test(left) && !japanese.test(right)) ||
				/\p{Decimal_Number}/u.test(left + right)
			)
				return space;
			if (before && after) {
				return after.x0 - before.x1 <= Math.max(2, Math.max(height(before), height(after)) * 0.62)
					? ''
					: space;
			}
			return space;
		})
		.trim();
}

export function parseDueDate(value: string | undefined) {
	if (!value) return null;
	const [year, month, day] = value.replace(/\s/g, '').split(/[/.-]/);
	const iso = [
		year.length === 2 ? '20' + year : year,
		month.padStart(2, '0'),
		day.padStart(2, '0')
	].join('-');
	const date = new Date(iso + 'T00:00:00Z');
	return year !== '0000' &&
		Number.isFinite(date.getTime()) &&
		date.toISOString().slice(0, 10) === iso
		? iso
		: null;
}

export function commonDueDate(
	titles: string[],
	dates: (string | null)[],
	printedTotal: number | null,
	incomplete: boolean
) {
	return !incomplete &&
		dates.length === titles.length &&
		(printedTotal === null || printedTotal === titles.length) &&
		dates.every((date) => date === dates[0])
		? (dates[0] ?? null)
		: null;
}
