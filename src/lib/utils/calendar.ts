const tokyoDate = new Intl.DateTimeFormat('ja-JP', {
	timeZone: 'Asia/Tokyo',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

export const weekdays = ['日', '月', '火', '水', '木', '金', '土'];

export function todayInTokyo(now = new Date()): string {
	const parts = tokyoDate.formatToParts(now);
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((entry) => entry.type === type)?.value ?? '';
	return [part('year').padStart(4, '0'), part('month'), part('day')].join('-');
}

export function shiftMonth(month: string, offset: number): string {
	const date = new Date(month + '-01T00:00:00Z');
	date.setUTCMonth(date.getUTCMonth() + offset);
	return date.getUTCFullYear() >= 0 && date.getUTCFullYear() <= 9999
		? date.toISOString().slice(0, 7)
		: month;
}

export function monthCells(month: string): (string | null)[] {
	const date = new Date(month + '-01T00:00:00Z');
	const cells: (string | null)[] = Array.from({ length: date.getUTCDay() }, () => null);
	while (date.toISOString().startsWith(month)) {
		cells.push(date.toISOString().slice(0, 10));
		date.setUTCDate(date.getUTCDate() + 1);
	}
	return cells;
}

export function monthLabel(month: string): string {
	return `${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月`;
}

export function dayLabel(date: string): string {
	const weekday = weekdays[new Date(date + 'T00:00:00Z').getUTCDay()];
	return `${monthLabel(date)}${Number(date.slice(8))}日（${weekday}曜日）`;
}
