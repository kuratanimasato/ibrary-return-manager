import { expect, test } from '@playwright/test';

test('一括登録は全行を確認し、保存が中断した場合は全件を取り消して再試行できる', async ({
	page
}) => {
	await page.addInitScript(() => {
		window.validationScriptViolations = [];
		document.addEventListener('securitypolicyviolation', (event) => {
			if (event.effectiveDirective.startsWith('script-src')) {
				window.validationScriptViolations.push(event.effectiveDirective);
			}
		});
	});
	await page.goto('/');
	await expect(page.getByRole('button', { name: '書籍を登録する' })).toBeEnabled();
	await page.locator('#title').fill('既存の書籍');
	await page.locator('#lending').fill('個別貸出館');
	await page.locator('#due').fill('2028-02-29');
	await page.getByRole('button', { name: '書籍を登録する' }).click();
	const active = page.getByRole('region', { name: /貸出中の本/ });
	await expect(active.getByRole('heading', { name: '貸出中の本 1 冊' })).toBeVisible();

	await page.getByText('複数の書籍を一括登録', { exact: true }).click();
	const review = page.getByRole('button', { name: '登録内容を確認する' });
	await review.click();
	await expect(page.getByText('貸出館を入力してください。')).toBeVisible();
	await expect(page.getByText('有効な返却期限を入力してください。')).toBeVisible();
	await expect(page.getByText('書名を入力してください。')).toBeVisible();
	await page.locator('#batch-lending').fill('共通貸出館');
	await page.locator('#batch-due').fill('2028-03-01');
	const first = page.getByRole('group', { name: '書籍 1', exact: true });
	await first.getByLabel('書名（必須）').fill('一括登録の本 1');
	await first.getByLabel('返却先（任意）').fill('返却先A');
	await page.getByRole('button', { name: '書籍を追加', exact: true }).click();
	const second = page.getByRole('group', { name: '書籍 2', exact: true });
	await expect(second.getByLabel('書名（必須）')).toBeFocused();
	await second.getByLabel('書名（必須）').fill('　');
	await review.click();
	await expect(second.getByText('書名を入力してください。')).toBeVisible();
	await expect(page.getByRole('button', { name: 'この内容で一括登録する' })).toHaveCount(0);
	await second.getByLabel('書名（必須）').fill('一括登録の本 2');
	await second.getByLabel('所蔵館（任意）').fill('所蔵館B');
	await page.getByRole('button', { name: '書籍を追加', exact: true }).click();
	await page.getByRole('button', { name: '書籍 3を入力から外す' }).click();

	await review.click();
	await expect(page.getByRole('heading', { name: '2冊の登録内容を確認' })).toBeFocused();
	const batch = page.locator('details').filter({ hasText: '複数の書籍を一括登録' });
	await expect(batch).toContainText('共通貸出館');
	await expect(batch).toContainText('2028/03/01');
	await expect(batch.getByRole('listitem').first()).toContainText('返却先A');
	await expect(batch.getByRole('listitem').last()).toContainText('所蔵館B');
	await page.getByRole('button', { name: '入力に戻る' }).click();
	await expect(second.getByLabel('書名（必須）')).toHaveValue('一括登録の本 2');
	await expect(active.getByRole('article')).toHaveCount(1);
	await review.click();

	await page.evaluate(() => {
		const add = IDBObjectStore.prototype.add;
		IDBObjectStore.prototype.add = function (...args) {
			const request = add.apply(this, args);
			IDBObjectStore.prototype.add = add;
			request.addEventListener('success', () => this.transaction.abort());
			return request;
		};
	});
	const confirm = page.getByRole('button', { name: 'この内容で一括登録する' });
	await confirm.click();
	await expect(batch.getByRole('alert')).toContainText('入力内容を保持しました');
	await expect(active.getByRole('article')).toHaveCount(1);
	await confirm.click();
	await expect(page.getByText('2冊を一括登録しました。')).toBeVisible();
	await expect(active.getByRole('heading', { name: '貸出中の本 3 冊' })).toBeVisible();
	expect(await page.evaluate(() => window.validationScriptViolations)).toEqual([]);
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.reload();
	const firstCard = active.getByRole('article').filter({ hasText: '一括登録の本 1' });
	const secondCard = active.getByRole('article').filter({ hasText: '一括登録の本 2' });
	await expect(firstCard).toContainText('返却先A');
	await expect(firstCard).toContainText('返却先 未確認');
	await expect(secondCard).toContainText('返却先 未確認');
	await expect(secondCard).toContainText('所蔵館B');
	await expect(secondCard).toContainText('共通貸出館');
	await expect(active.getByText('既存の書籍')).toBeVisible();
	expect(await page.evaluate(() => window.validationScriptViolations)).toEqual([]);
});

test('上限を超える旧データは読み込め、書名を変えずに返却期限を更新できる', async ({ page }) => {
	const title = '旧データの書名' + '本'.repeat(301);
	await page.addInitScript((title) => {
		localStorage.setItem(
			'library-return-manager-svelte.v1',
			JSON.stringify([
				{
					id: 'legacy-id',
					title,
					lendingLibrary: '貸出館',
					owningLibrary: '',
					returnTo: '返却先',
					dueDate: '2028-02-29',
					returnConfirmed: true,
					returned: false
				}
			])
		);
	}, title);

	await page.goto('/');
	await page.getByRole('button', { name: /旧データの書名.*を編集/ }).click();
	await expect(page.locator('#title')).toHaveValue(title);
	await page.locator('#due').fill('2028-03-01');
	await page.getByRole('button', { name: '変更を保存する' }).click();
	await expect(page.getByText('書籍を更新しました。')).toBeVisible();
	await page.reload();
	const card = page
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: title, exact: true }) });
	await expect(card.locator('time')).toHaveAttribute('datetime', '2028-03-01');
	await expect(card).toContainText('返却先 確認済み');
});

test('一括登録への直接アクセスと再読み込みでフォームを開く', async ({ page }) => {
	await page.goto('/#batch-registration');
	const form = page.locator('#batch-registration');
	const field = form.getByLabel('貸出館（必須）');
	await expect(field).toBeVisible();
	await page.reload();
	await expect(field).toBeVisible();
	await field.fill('入力中の貸出館');
	await form.locator('summary').click();
	await expect(field).toBeHidden();
	await form.locator('summary').click();
	await expect(field).toBeVisible();
	await expect(field).toHaveValue('入力中の貸出館');
});
