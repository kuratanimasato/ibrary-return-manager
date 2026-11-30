import { expect, test } from '@playwright/test';

const instant = new Date('2028-02-28T15:00:00Z');
const legacyKey = 'library-return-manager-svelte.v1';
const unsafeTitle = '<img src=x onerror=alert(1)>';
const day = (page, number) => page.getByRole('button', { name: new RegExp(`月${number}日（`) });
const nav = (page) => page.getByRole('navigation', { name: 'メインナビゲーション' });
async function openNavigation(page) {
	const menu = page.getByRole('button', { name: 'メニュー', exact: true });
	if ((await menu.getAttribute('aria-expanded')) === 'false') await menu.click();
}
async function go(page, name) {
	await openNavigation(page);
	await nav(page).getByRole('link', { name, exact: true }).click();
}

test.use({ timezoneId: 'America/Los_Angeles' });

test('直接アクセス、日付操作、全貸出中データ、再読み込みと本番CSP @csp', async ({
	page,
	context
}) => {
	await page.clock.setFixedTime(instant);
	await page.addInitScript(() => {
		window.calendarCspViolations = [];
		document.addEventListener('securitypolicyviolation', (event) => {
			window.calendarCspViolations.push(event.effectiveDirective);
		});
	});
	const entry = {
		title: '一般書籍',
		lendingLibrary: '貸出館A',
		owningLibrary: '',
		dueDate: '2028-02-29',
		returnTo: '返却先A',
		returnConfirmed: true,
		returned: false
	};
	await context.addInitScript(
		({ key, entries }) => {
			if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(entries));
		},
		{
			key: legacyKey,
			entries: [
				...Array.from({ length: 20 }, (_, id) => ({ ...entry, id: String(id) })),
				{
					...entry,
					id: 'unconfirmed',
					title: unsafeTitle,
					lendingLibrary: '貸出館B',
					returnTo: unsafeTitle,
					returnConfirmed: false
				},
				{
					...entry,
					id: 'overdue',
					title: '期限超過の書籍',
					dueDate: '2028-02-28',
					returnTo: '',
					returnConfirmed: false
				},
				{ ...entry, id: 'returned', title: '返却済みの書籍', returned: true }
			]
		}
	);

	const response = await page.goto('/calendar');
	expect(response.status()).toBe(200);
	const csp = response.headers()['content-security-policy'];
	expect(csp).toContain("frame-ancestors 'none'");
	expect(csp).not.toContain("'unsafe-eval'");
	if (process.env.CSP_TEST_DEV !== '1') expect(csp).not.toContain("'unsafe-inline'");
	await expect(page).toHaveTitle('返却期限カレンダー | 図書館ノート');
	const skip = page.getByRole('link', { name: '本文へ移動' });
	await skip.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('main')).toBeFocused();
	await openNavigation(page);
	await expect(nav(page).getByRole('link', { name: 'カレンダー' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(day(page, 29)).toHaveAccessibleName(/返却予定21冊$/);
	await expect(day(page, 29).locator('svg[aria-hidden="true"]')).toBeVisible();
	await expect(day(page, 27).locator('svg')).toHaveCount(0);
	await expect(day(page, 29)).toHaveAttribute('aria-current', 'date');
	await expect(day(page, 29)).toHaveAttribute('aria-pressed', 'true');
	// SvelteKit’s route announcer can report an inline-style violation during startup.
	const startupViolations = await page.evaluate(() => window.calendarCspViolations.slice());
	await expect(page.getByRole('heading', { name: unsafeTitle })).toBeVisible();
	await expect(page.getByText(unsafeTitle, { exact: true })).toHaveCount(2);
	await expect(page.locator('main img')).toHaveCount(0);
	await expect(page.getByText('返却先 未確認', { exact: true })).toBeVisible();
	await expect(page.getByText('返却済みの書籍')).toHaveCount(0);

	await day(page, 27).focus();
	await page.keyboard.press('Tab');
	await expect(day(page, 28)).toBeFocused();
	await page.keyboard.press('Space');
	await expect(day(page, 28)).toHaveAttribute('aria-pressed', 'true');
	await expect(day(page, 28)).toBeFocused();
	await expect(page.getByText('期限超過', { exact: true })).toBeVisible();
	await expect(page.getByText('未入力・要確認', { exact: true })).toBeVisible();
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	await expect(day(page, 29)).toHaveAttribute('aria-pressed', 'true');

	await page.getByRole('button', { name: '翌月' }).click();
	await expect(page.getByRole('heading', { name: '2028年3月', exact: true })).toBeVisible();
	await expect(page.getByText('この月に返却予定はありません。')).toBeVisible();
	await expect(page.getByText('この日に返却予定はありません。')).toBeVisible();
	await page.getByRole('button', { name: '前月' }).click();
	await expect(day(page, 1)).toHaveAttribute('aria-pressed', 'true');
	await page.getByRole('button', { name: '今月に戻る' }).click();
	await expect(day(page, 29)).toHaveAttribute('aria-pressed', 'true');

	for (const width of [320, 1200]) {
		await page.setViewportSize({ width, height: 844 });
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		expect((await day(page, 29).boundingBox()).height).toBeGreaterThanOrEqual(44);
	}
	expect(await page.evaluate(() => window.calendarCspViolations)).toEqual(startupViolations);
	await page.reload();
	await expect(day(page, 29)).toHaveAccessibleName(/返却予定21冊$/);
});

test('書籍の登録・編集・返却・削除の完了後に往復すると予定を更新する', async ({ page }) => {
	await page.clock.setFixedTime(instant);
	await page.goto('/');
	const book = page
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: '試験本' }) });
	const add = async (date) => {
		await page.locator('#title').fill('試験本');
		await page.locator('#lending').fill('貸出館');
		await page.locator('#due').fill(date);
		await page.getByRole('button', { name: '書籍を登録する' }).click();
		await expect(page.getByText('書籍を登録しました。')).toBeVisible();
	};

	await add('2028-02-29');
	await go(page, 'カレンダー');
	await expect(day(page, 29)).toHaveAccessibleName(/返却予定1冊$/);
	await page.goBack();
	await openNavigation(page);
	await expect(nav(page).getByRole('link', { name: '書籍管理' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await page.goForward();
	await expect(day(page, 29)).toHaveAccessibleName(/返却予定1冊$/);

	await go(page, '書籍管理');
	await book.getByRole('button', { name: '試験本を編集' }).click();
	await page.locator('#due').fill('2028-02-28');
	await page.getByRole('button', { name: '変更を保存する' }).click();
	await expect(page.getByText('書籍を更新しました。')).toBeVisible();
	await go(page, 'カレンダー');
	await expect(day(page, 29)).toHaveAccessibleName(/返却予定0冊$/);
	await expect(day(page, 28)).toHaveAccessibleName(/返却予定1冊 期限超過$/);
	await expect(day(page, 29).locator('svg')).toHaveCount(0);
	await expect(day(page, 28).locator('svg')).toBeVisible();

	await go(page, '書籍管理');
	await book.getByRole('button', { name: '返却済みにする' }).click();
	await expect(page.getByText('返却済みに変更しました。')).toBeVisible();
	await go(page, 'カレンダー');
	await expect(day(page, 28)).toHaveAccessibleName(/返却予定0冊$/);
	await expect(day(page, 28).locator('svg')).toHaveCount(0);

	await go(page, '書籍管理');
	await add('2028-02-29');
	page.once('dialog', (dialog) => dialog.accept());
	await book
		.filter({ has: page.getByRole('button', { name: '返却済みにする' }) })
		.getByRole('button', { name: '試験本を削除' })
		.click();
	await expect(page.getByText('書籍を削除しました。')).toBeVisible();
	await go(page, 'カレンダー');
	await expect(day(page, 29)).toHaveAccessibleName(/返却予定0冊$/);
});

test('DBを読み込めないときは空の予定と区別してエラーを表示する', async ({ page }) => {
	await page.addInitScript((key) => localStorage.setItem(key, 'invalid JSON'), legacyKey);
	await page.goto('/calendar');
	await expect(page.getByRole('alert')).toContainText('返却予定を読み込めませんでした');
	await expect(page.getByText('この月に返却予定はありません。')).toHaveCount(0);
});
