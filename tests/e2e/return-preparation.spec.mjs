import { expect, test } from '@playwright/test';

const legacyKey = 'library-return-manager-svelte.v1';

test('貸出中の全冊を確認済みの返却先で集計し、未確認を分ける', async ({ page }) => {
	const draft = {
		title: '未来の本',
		lendingLibrary: '貸出館',
		owningLibrary: '所蔵館',
		dueDate: '2028-02-29',
		returnTo: '返却先A',
		returnConfirmed: true,
		returned: false
	};
	const unsafeTitle = '<img src=x onerror=alert(1)>';
	const books = [
		...Array.from({ length: 20 }, (_, index) => ({
			...draft,
			id: String(index),
			title: '同じ期限の本 ' + index
		})),
		{ ...draft, id: 'early', title: unsafeTitle, dueDate: '2028-02-28', returnTo: ' 返却先A ' },
		{ ...draft, id: 'other', returnTo: '返却先B' },
		{ ...draft, id: 'not-confirmed', title: '確認待ちの本', returnConfirmed: false },
		{ ...draft, id: 'blank', title: '未入力の本', returnTo: '', returnConfirmed: false },
		{ ...draft, id: 'returned', title: '返却済みの本', returned: true }
	];
	await page.addInitScript(({ key, books }) => localStorage.setItem(key, JSON.stringify(books)), {
		key: legacyKey,
		books
	});

	await page.goto('/');
	const menu = page.getByRole('button', { name: 'メニュー', exact: true });
	await menu.click();
	const nav = page.getByRole('navigation', { name: 'メインナビゲーション' });
	const groupLink = nav.getByRole('link', { name: '返却先別グループ・返却準備チェックリスト' });
	for (const link of [
		nav.getByRole('link', { name: '書籍管理' }),
		nav.getByRole('link', { name: 'カレンダー' }),
		groupLink
	]) {
		await expect(link.locator('svg')).toBeVisible();
		await expect(link.locator('svg')).toHaveAttribute('aria-hidden', 'true');
	}
	await groupLink.click();
	await expect(page).toHaveURL(/\/return-preparation#return-groups$/);
	await expect(menu).toHaveAttribute('aria-expanded', 'false');
	await menu.click();
	await expect(groupLink).toHaveAttribute('aria-current', 'location');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('heading', { name: '返却準備チェックリスト' })).toBeVisible();
	await expect(page.getByRole('region').getByRole('heading', { level: 2 })).toHaveText([
		'返却先A',
		'返却先B',
		'返却先未確認'
	]);
	const firstGroup = page.getByRole('region', { name: '返却先A' });
	await expect(firstGroup.getByText('貸出中 21冊')).toBeVisible();
	const items = firstGroup.getByRole('listitem');
	await expect(items).toHaveCount(21);
	await expect(items.first()).toContainText(unsafeTitle);
	await expect(items.first().locator('time')).toHaveAttribute('datetime', '2028-02-28');
	await expect(items.first().locator('img')).toHaveCount(0);
	await expect(items.nth(1)).toContainText('同じ期限の本 0');
	await expect(items.last()).toContainText('同じ期限の本 19');
	await expect(page.getByRole('region', { name: '返却先B' })).toContainText('貸出中 1冊');
	const unconfirmed = page.getByRole('region', { name: '返却先未確認' });
	await expect(unconfirmed).toContainText('貸出中 2冊');
	await expect(unconfirmed).toContainText('返却する前に返却先を確認してください。');
	await expect(unconfirmed.getByRole('listitem')).toHaveText([/確認待ちの本/, /未入力の本/]);
	await expect(page.getByText('返却済みの本')).toHaveCount(0);

	await page.setViewportSize({ width: 1280, height: 800 });
	await page.reload();
	await expect(firstGroup.getByRole('listitem')).toHaveCount(21);
	await page.getByRole('link', { name: '本文へ移動' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('main')).toBeFocused();
});

test('貸出中の書籍がゼロの場合は空の状態を表示する', async ({ page }) => {
	await page.goto('/return-preparation');
	await expect(page.getByRole('status')).toHaveText('貸出中の書籍はありません。');
});

test('読み込み失敗は空の状態と区別して知らせる', async ({ page }) => {
	await page.addInitScript((key) => localStorage.setItem(key, 'invalid JSON'), legacyKey);
	await page.goto('/return-preparation');
	await expect(page.getByRole('alert')).toContainText('貸出中の書籍を読み込めませんでした');
	await expect(page.getByText('貸出中の書籍はありません。')).toHaveCount(0);
});

test('準備チェックは永続化し、別タブの変更を反映してグループ単位で解除できる', async ({
	page,
	context
}) => {
	const book = {
		lendingLibrary: '貸出館',
		owningLibrary: '',
		dueDate: '2028-02-29',
		returnTo: '返却先A',
		returnConfirmed: true,
		returned: false
	};
	await page.addInitScript(({ key, books }) => localStorage.setItem(key, JSON.stringify(books)), {
		key: legacyKey,
		books: [
			{ ...book, id: 'first', title: '書籍その一' },
			{ ...book, id: 'second', title: '書籍その二' },
			{ ...book, id: 'other', title: '別の館の書籍', returnTo: '返却先B' },
			{ ...book, id: 'unconfirmed', title: '未確認の書籍', returnConfirmed: false }
		]
	});
	await page.goto('/return-preparation');
	const group = page.getByRole('region', { name: '返却先A' });
	const first = group.getByRole('checkbox', { name: '書籍その一' });
	const second = group.getByRole('checkbox', { name: '書籍その二' });
	const other = page.getByRole('checkbox', { name: '別の館の書籍' });
	const status = group.getByRole('status');
	const reset = group.getByRole('button', { name: 'チェックをリセット' });
	await expect(status).toHaveText('準備済み 0冊 / 対象 2冊');
	await expect(reset).toBeDisabled();
	await expect(
		page.getByRole('region', { name: '返却先未確認' }).getByRole('checkbox')
	).toHaveCount(0);

	await first.focus();
	await page.keyboard.press('Space');
	await expect(first).toBeChecked();
	await second.click();
	await expect(status).toContainText('準備完了');
	await other.click();
	await expect(other).toBeChecked();
	await page.reload();
	await expect(status).toContainText('準備済み 2冊 / 対象 2冊');
	await expect(other).toBeChecked();

	const management = await context.newPage();
	await management.goto('/');
	const firstCard = management.getByRole('article').filter({ hasText: '書籍その一' });
	await expect(firstCard.getByRole('button', { name: '返却済みにする' })).toBeEnabled();
	await firstCard.getByRole('button', { name: '書籍その一を編集' }).click();
	await management.locator('#due').fill('2028-02-28');
	await management.getByRole('button', { name: '変更を保存する' }).click();
	await expect(group.locator('time').first()).toHaveAttribute('datetime', '2028-02-28');
	await expect(first).toBeChecked();

	await firstCard.getByRole('button', { name: '書籍その一を編集' }).click();
	await management.locator('#destination').fill('返却先B');
	await management.getByRole('button', { name: '返却先を確認' }).click();
	await management.getByRole('button', { name: '変更を保存する' }).click();
	const moved = page.getByRole('region', { name: '返却先B' }).getByRole('checkbox', {
		name: '書籍その一'
	});
	await expect(moved).toBeVisible();
	await expect(moved).not.toBeChecked();
	await expect(status).toHaveText('準備済み 1冊 / 対象 1冊 準備完了');

	await reset.click();
	await expect(second).not.toBeChecked();
	await expect(other).toBeChecked();
	await expect(status).toHaveText('準備済み 0冊 / 対象 1冊');

	await firstCard.getByRole('button', { name: '返却済みにする' }).click();
	await expect(moved).toHaveCount(0);
	await expect(management.getByText('返却済みに変更しました。')).toBeVisible();
});
