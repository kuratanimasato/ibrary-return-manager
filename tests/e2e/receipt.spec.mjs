import { readFile } from 'node:fs/promises';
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
	await page.getByRole('button', { name: '認識行を手動で選ぶ' }).click();
	const jp = page.getByRole('checkbox', { name: /日.*本/ });
	await expect(jp).toBeVisible({ timeout: 20000 });
	await expect(jp).not.toBeChecked();
	await expect(page.getByRole('checkbox', { name: /Library/ })).not.toBeChecked();
	await jp.focus();
	await page.keyboard.press('Space');
	await page.getByRole('button', { name: '選んだ行を候補に追加' }).click();
	await page.getByRole('button', { name: '一括登録フォームへ反映' }).click();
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
		const lines = attempt === 2 ? [] : [{ text: markup }, { text: '本'.repeat(301) }];
		return route.fulfill({
			contentType: 'application/javascript',
			body: 'onmessage = () => postMessage(' + JSON.stringify({ kind: 'result', lines }) + ')'
		});
	});
	await page.goto('/#batch-registration');
	await page.locator('#batch-lending').fill('入力済み館');
	await page.locator('#batch-due').fill('2028-03-01');
	await page.locator('#receipt-file').setInputFiles({
		name: 'test.png',
		mimeType: 'image/png',
		buffer: await readFile('static/icons/book-192.png')
	});
	const read = page.getByRole('button', { name: '画像を読み取る' });
	await read.click();
	await expect(page.getByText(/OCRを起動できませんでした/)).toBeVisible();
	await read.click();
	await expect(page.getByText('文字が見つかりませんでした。')).toBeVisible();
	await read.click();
	await page.getByRole('button', { name: '認識行を手動で選ぶ' }).click();
	const options = page.locator('.candidate');
	await expect(options.first()).toHaveText(markup);
	await expect(options.locator('b')).toHaveCount(0);
	await options.last().click();
	await options.first().click();
	await page.getByRole('button', { name: '選んだ行を候補に追加' }).click();
	await page.getByRole('button', { name: '一括登録フォームへ反映' }).click();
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
		name: 'receipt.png',
		mimeType: 'image/png',
		buffer: await readFile('static/icons/book-192.png')
	});
	await page.getByRole('button', { name: '画像を読み取る' }).click();
	await expect(page.getByText('読み取り中 50%')).toBeVisible();
	await page.locator('header a[href="/calendar"]').click();
	await expect(page).toHaveURL(/\/calendar$/);
	await page.goBack();
	await expect(page.getByRole('button', { name: '画像を読み取る' })).toBeDisabled();
	await expect(page.locator('#batch-title-0')).toHaveValue('');
});

const expectedTitles = ['Astroフロントエンド', 'これからはじめるLara', '発達障害フリーランス'];

for (const format of ['jpeg', 'png']) {
	test(`大泉町立図書館の${format.toUpperCase()}を実際に読み取り、3冊の書名を表示する`, async ({
		page
	}) => {
		await page.goto('/#batch-registration');
		await expect(page.locator('#receipt-file')).toBeEnabled();
		const bytes = await page.evaluate(async (format) => {
			const canvas = document.createElement('canvas');
			canvas.width = 1150;
			canvas.height = 500;
			const ctx = canvas.getContext('2d');
			ctx.fillStyle = 'white';
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.fillStyle = 'black';
			ctx.font = '44px sans-serif';
			ctx.fillText('大泉町立図書館', 30, 70);
			ctx.fillText('貸出    資料コード    延滞    返却予定', 30, 140);
			for (const [index, [title, code]] of [
				['Astroフロントエンド', '130353006'],
				['これからはじめるLara', '130353279'],
				['発達障害フリーランス', '112051610']
			].entries()) {
				const y = 210 + index * 65;
				ctx.fillText(title, 30, y);
				ctx.fillText(code, Math.max(470, 30 + ctx.measureText(title).width), y);
				ctx.fillText('26/12/08', 820, y);
			}
			ctx.font = '44px IPAGothic, sans-serif';
			ctx.fillText('計 3 冊', 820, 422);
			const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/' + format, 0.92));
			return Array.from(new Uint8Array(await blob.arrayBuffer()));
		}, format);
		await page.locator('#receipt-file').setInputFiles({
			name: 'receipt.' + format,
			mimeType: 'image/' + format,
			buffer: Buffer.from(bytes)
		});
		await page.getByRole('button', { name: '画像を読み取る' }).click();
		for (const [index, title] of expectedTitles.entries()) {
			await expect(
				page.getByRole('textbox', { name: '書名候補 ' + (index + 1), exact: true })
			).toHaveValue(title, { timeout: 20000 });
		}
		await expect(page.getByText(/^書名候補 3冊/)).toBeVisible();
		const library = page.getByRole('checkbox', { name: '貸出館 大泉町立図書館 を反映' });
		const date = page.getByRole('checkbox', { name: '返却期限 2026-12-08 を反映' });
		await expect(library).toBeChecked();
		await expect(date).toBeChecked();
		await expect(page.locator('#batch-lending')).toHaveValue('');
		await expect(page.locator('#batch-due')).toHaveValue('');
		if (format === 'png') {
			await page.locator('#batch-lending').fill('入力済み館');
			await page.locator('#batch-due').fill('2028-03-01');
		}
		await page.getByRole('button', { name: '一括登録フォームへ反映' }).click();
		await expect(page.locator('#batch-lending')).toHaveValue(
			format === 'jpeg' ? '大泉町立図書館' : '入力済み館'
		);
		await expect(page.locator('#batch-due')).toHaveValue(
			format === 'jpeg' ? '2026-12-08' : '2028-03-01'
		);
	});
}

test('書名候補を編集して冊数を照合し、既入力を保持してフォームへ反映する', async ({ page }) => {
	const lines = [
		'大泉町立図書館',
		'貸出 資料コード 返却予定',
		'Astroフロントエンド 130353006 26/12/08',
		'これからはじめるLara130353279 26/12/08',
		'計 3冊'
	].map((text) => ({ text }));
	await page.route('**/ocr/v7/receipt-worker.js', (route) =>
		route.fulfill({
			contentType: 'application/javascript',
			body: 'onmessage = () => postMessage(' + JSON.stringify({ kind: 'result', lines }) + ')'
		})
	);
	await page.goto('/#batch-registration');
	await page.locator('#batch-title-0').fill('入力済みの本');
	await page.locator('#batch-lending').fill('入力済み館');
	await page.locator('#batch-due').fill('2028-03-01');
	await page.locator('#receipt-file').setInputFiles({
		name: 'receipt.png',
		mimeType: 'image/png',
		buffer: await readFile('static/icons/book-192.png')
	});
	const active = page.getByRole('region', { name: /貸出中の本/ });
	await page.getByRole('button', { name: '画像を読み取る' }).click();
	const warning = page.getByText('候補の冊数がレシート記載の冊数と一致しません。');
	await expect(page.getByText(/書名候補 2冊.*レシート記載 3冊/)).toBeVisible();
	await expect(warning).toBeVisible();
	await expect(active.getByRole('article')).toHaveCount(0);
	await page.getByRole('textbox', { name: '書名候補 1', exact: true }).fill('訂正した書名');
	await page.getByRole('button', { name: '書名候補 2を削除' }).click();
	await page.getByRole('button', { name: '書名候補を追加' }).click();
	await page.getByRole('textbox', { name: '書名候補 2', exact: true }).fill('追加の本');
	await page.getByRole('button', { name: '書名候補を追加' }).click();
	await page.getByRole('textbox', { name: '書名候補 3', exact: true }).fill('発達障害フリーランス');
	await expect(warning).toHaveCount(0);
	await page.getByRole('button', { name: '一括登録フォームへ反映' }).click();
	await expect(page.locator('#batch-title-0')).toHaveValue('入力済みの本');
	await expect(page.locator('#batch-title-1')).toHaveValue('訂正した書名');
	await expect(page.locator('#batch-title-2')).toHaveValue('追加の本');
	await expect(page.locator('#batch-title-3')).toHaveValue('発達障害フリーランス');
	await expect(page.locator('#batch-lending')).toHaveValue('入力済み館');
	await expect(active.getByRole('article')).toHaveCount(0);
	await page.getByRole('button', { name: '登録内容を確認する' }).click();
	await page.getByRole('button', { name: 'この内容で一括登録する' }).click();
	await expect(active.getByRole('article')).toHaveCount(4);
});

for (const format of ['jpeg', 'png']) {
	test(`${format.toUpperCase()}の指定範囲だけをOCRで認識する`, async ({ page }) => {
		await page.goto('/#batch-registration');
		const bytes = await page.evaluate(async (format) => {
			const canvas = document.createElement('canvas');
			canvas.width = 840;
			canvas.height = 300;
			const ctx = canvas.getContext('2d');
			ctx.fillStyle = 'white';
			ctx.fillRect(0, 0, 840, 300);
			ctx.fillStyle = 'black';
			ctx.font = '44px sans-serif';
			ctx.fillText('Outside Marker', 30, 65);
			ctx.fillText('Selected Book 2', 30, 185);
			const image = await new Promise((resolve) => canvas.toBlob(resolve, 'image/' + format));
			return Array.from(new Uint8Array(await image.arrayBuffer()));
		}, format);
		await page.locator('#receipt-file').setInputFiles({
			name: 'crop.' + format,
			mimeType: 'image/' + format,
			buffer: Buffer.from(bytes)
		});
		await page.getByRole('button', { name: '画像上で読み取り範囲を指定' }).click();
		if (format === 'jpeg') {
			const preview = page.locator('canvas[aria-label="読み取り範囲を指定するレシート画像"]');
			await expect(preview).toBeVisible();
			await preview.scrollIntoViewIfNeeded();
			const box = await preview.boundingBox();
			await page.mouse.move(box.x + box.width * 0.02, box.y + box.height * 0.35);
			await page.mouse.down();
			await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.8, { steps: 4 });
			await page.mouse.up();
		} else {
			await page.getByLabel('上（%）').fill('35');
			await page.getByLabel('下（%）').fill('80');
		}
		await page.getByRole('button', { name: '指定した範囲を読み取る' }).click();
		await expect(page.getByRole('textbox', { name: '書名候補 1', exact: true })).toHaveValue(
			'Selected Book 2',
			{ timeout: 20000 }
		);
		await expect(page.getByRole('textbox', { name: /書名候補/ })).toHaveCount(1);
		await page.getByRole('button', { name: '認識行を手動で選ぶ' }).click();
		await expect(page.getByText('Outside Marker')).toHaveCount(0);
		await page.getByRole('button', { name: '一括登録フォームへ反映' }).click();
		await expect(page.locator('#batch-title-0')).toHaveValue('Selected Book 2');
	});
}

test('太田の合成JPEGを実際に読み取り4冊と共通期限を表示する', async ({ page }) => {
	await page.goto('/#batch-registration');
	const titles = [
		'開発系エンジニアのた',
		'つくって、壊して、直',
		'Web技術がこれ1冊',
		'プロジェクトマネジメ'
	];
	const bytes = await page.evaluate(async (titles) => {
		const canvas = document.createElement('canvas');
		canvas.width = 1220;
		canvas.height = 620;
		const ctx = canvas.getContext('2d');
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 1220, 620);
		ctx.fillStyle = 'black';
		ctx.font = '44px IPAGothic, sans-serif';
		ctx.fillText('貸出票', 40, 60);
		ctx.fillText('貸出資料', 100, 130);
		ctx.fillText('返却期限', 900, 130);
		for (const [index, title] of titles.entries()) {
			const y = 200 + index * 66;
			ctx.fillText('◇', 40, y);
			ctx.fillText(title, 100, y);
			ctx.fillText('/中', 710, y);
			ctx.fillText('26/12/12', 900, y);
		}
		ctx.fillText('現在貸出件数 4件', 730, 475);
		ctx.fillText('太田市立中央図書館', 650, 550);
		const image = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
		return Array.from(new Uint8Array(await image.arrayBuffer()));
	}, titles);
	await page.locator('#receipt-file').setInputFiles({
		name: 'ota.jpg',
		mimeType: 'image/jpeg',
		buffer: Buffer.from(bytes)
	});
	await page.getByRole('button', { name: '画像を読み取る' }).click();
	await expect
		.poll(
			() =>
				page
					.getByRole('textbox', { name: /書名候補 \d/ })
					.evaluateAll((inputs) => inputs.map((input) => input.value)),
			{ timeout: 20000 }
		)
		.toEqual(titles);
	await expect(page.getByRole('checkbox', { name: '返却期限 2026-12-12 を反映' })).toBeChecked();
	await expect(
		page.getByRole('checkbox', { name: '貸出館 太田市立中央図書館 を反映' })
	).toBeChecked();
});

test('認識済みの行を指定した図書館の形式で再解析する', async ({ page }) => {
	const lines = [{ text: '◇ C#入門／中 26/12/12' }];
	await page.route('**/ocr/v7/receipt-worker.js', (route) =>
		route.fulfill({
			contentType: 'application/javascript',
			body: 'onmessage = () => postMessage(' + JSON.stringify({ kind: 'result', lines }) + ')'
		})
	);
	await page.goto('/#batch-registration');
	await page.locator('#receipt-file').setInputFiles({
		name: 'receipt.png',
		mimeType: 'image/png',
		buffer: await readFile('static/icons/book-192.png')
	});
	await page.getByRole('button', { name: '画像を読み取る' }).click();
	await expect(page.getByText(/書名を抽出できませんでした/)).toBeVisible();
	await page.getByLabel('レシート形式').selectOption('ota');
	await expect(page.getByRole('textbox', { name: '書名候補 1', exact: true })).toHaveValue(
		'C#入門'
	);
	await expect(page.getByRole('checkbox', { name: '返却期限 2026-12-12 を反映' })).toBeChecked();
});
