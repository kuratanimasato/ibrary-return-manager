import { expect, test } from '@playwright/test';

test('レシート画像から選んだ書名だけを取り込み、確認後に保存する', async ({
	page,
	context,
	baseURL
}) => {
	const requests = [];
	context.on('request', (request) => requests.push(request));
	await page.goto('/#batch-registration');
	const file = page.getByLabel('レシート画像（JPEG・PNG）');
	const read = page.getByRole('button', { name: '画像を読み取る' });
	await expect(file).toBeEnabled();
	await page.locator('#batch-title-0').fill('手入力の本');
	const bytes = await page.evaluate(async () => {
		const canvas = document.createElement('canvas');
		canvas.width = 700;
		canvas.height = 200;
		const ctx = canvas.getContext('2d');
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 700, 200);
		ctx.fillStyle = 'black';
		ctx.font = '40px sans-serif';
		ctx.fillText('日本の図書館', 20, 65);
		ctx.fillText('Library Book', 20, 145);
		const blob = await new Promise((resolve) => canvas.toBlob(resolve));
		return Array.from(new Uint8Array(await blob.arrayBuffer()));
	});
	expect(requests.some((r) => r.url().includes('/ocr/'))).toBe(false);
	await file.setInputFiles({
		name: 'invalid.png',
		mimeType: 'image/png',
		buffer: Buffer.from('invalid')
	});
	await read.click();
	await expect(page.getByText('JPEGまたはPNGの画像を選んでください。')).toBeVisible();
	await file.setInputFiles({
		name: 'receipt.png',
		mimeType: 'image/png',
		buffer: Buffer.from(bytes)
	});
	await read.click();
	await page.getByRole('button', { name: '読み取りを中止' }).click();
	await expect(page.getByText('読み取りを中止しました。')).toBeVisible();
	await read.click();
	const jp = page.getByRole('checkbox', { name: /日.*本/ });
	await expect(jp).toBeVisible({ timeout: 20000 });
	await expect(jp).not.toBeChecked();
	await expect(page.getByRole('checkbox', { name: /Library/ })).not.toBeChecked();
	await jp.focus();
	await page.keyboard.press('Space');
	await page.getByRole('button', { name: '選んだ行を書名に取り込む' }).click();
	await expect(page.locator('#batch-title-0')).toHaveValue('手入力の本');
	await expect(page.locator('#batch-title-1')).toHaveValue(/日.*本/);
	await expect(page.locator('#batch-return-1')).toHaveValue('');
	await expect(page.locator('#batch-lending')).toHaveValue('');
	await expect(page.locator('#batch-due')).toHaveValue('');
	await page.locator('#batch-title-1').fill('日本の図書館');
	await page.locator('#batch-lending').fill('中央館');
	await page.locator('#batch-due').fill('2028-03-01');
	await page.getByRole('button', { name: '登録内容を確認する' }).click();
	await page.getByRole('button', { name: 'この内容で一括登録する' }).click();
	await expect(page.getByText('2冊を一括登録しました。')).toBeVisible();
	await page.reload();
	await expect(page.getByRole('article').filter({ hasText: '日本の図書館' })).toContainText(
		'返却先 未確認'
	);
	expect(
		requests
			.filter((r) => r.url().startsWith('http'))
			.every((r) => new URL(r.url()).origin === new URL(baseURL).origin && r.method() === 'GET')
	).toBe(true);
});

test('読取失敗と空の結果から再試行でき、候補は文字として安全に扱う', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	let attempt = 0;
	const markup = '<b>本の名前</b>';
	await page.route('**/ocr/v7/receipt-worker.js', (route) => {
		attempt++;
		if (attempt === 1) return route.abort();
		const lines = attempt === 2 ? [] : [markup, '本'.repeat(301)];
		return route.fulfill({
			contentType: 'application/javascript',
			body: 'onmessage = () => postMessage(' + JSON.stringify({ kind: 'result', lines }) + ')'
		});
	});
	await page.goto('/#batch-registration');
	await page.locator('#batch-lending').fill('入力済み館');
	await page.locator('#batch-due').fill('2028-03-01');
	await page.locator('#receipt-file').setInputFiles({
		name: 'test.jpg',
		mimeType: 'image/jpeg',
		buffer: Buffer.from([255, 216, 255])
	});
	const read = page.getByRole('button', { name: '画像を読み取る' });
	await read.click();
	await expect(page.getByText(/読み取れませんでした/)).toBeVisible();
	await read.click();
	await expect(page.getByText('文字が見つかりませんでした。')).toBeVisible();
	await read.click();
	const options = page.locator('.candidate');
	await expect(options.first()).toHaveText(markup);
	await expect(options.locator('b')).toHaveCount(0);
	await options.last().click();
	await options.first().click();
	await page.getByRole('button', { name: '選んだ行を書名に取り込む' }).click();
	await expect(page.locator('#batch-title-0')).toHaveValue(markup);
	await expect(page.locator('#batch-title-1')).toHaveValue('本'.repeat(301));
	await page.getByRole('button', { name: '登録内容を確認する' }).click();
	await expect(page.getByText('書名は300文字以内で入力してください。')).toBeVisible();
	await expect(page.locator('#batch-lending')).toHaveValue('入力済み館');
	await expect(page.locator('#batch-due')).toHaveValue('2028-03-01');
});

test('読み取り中に別画面へ移動すると、戻ったフォームに古い候補が残らない', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.route('**/ocr/v7/receipt-worker.js', (route) =>
		route.fulfill({
			contentType: 'application/javascript',
			body: 'onmessage = () => postMessage({kind:"progress",progress:0.5})'
		})
	);
	await page.goto('/#batch-registration');
	await page.locator('#receipt-file').setInputFiles({
		name: 'receipt.jpg',
		mimeType: 'image/jpeg',
		buffer: Buffer.from([255, 216, 255])
	});
	await page.getByRole('button', { name: '画像を読み取る' }).click();
	await expect(page.getByText('読み取り中 50%')).toBeVisible();
	await page.locator('header a[href="/calendar"]').click();
	await expect(page).toHaveURL(/\/calendar$/);
	await page.goBack();
	await expect(page.getByRole('button', { name: '画像を読み取る' })).toBeDisabled();
	await expect(page.locator('#batch-title-0')).toHaveValue('');
});
