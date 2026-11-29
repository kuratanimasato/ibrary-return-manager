import assert from 'node:assert/strict';
import { test } from '@playwright/test';

const database = 'library-return-manager-svelte';
const legacyKey = database + '.v1';
const formButton = '書籍を登録する';

const book = (id, returned = false) => ({
	id: String(id),
	title: '書籍 ' + id,
	lendingLibrary: '貸出館',
	owningLibrary: '所蔵館',
	returnTo: '返却先',
	dueDate: '2028-02-29',
	returnConfirmed: true,
	returned
});

function inBrowser(name, run, setup, prepare) {
	test(name, async ({ page, context }) => {
		if (setup) await context.addInitScript(setup, { legacyKey, database });
		const errors = [];
		const violations = [];
		await context.exposeBinding('recordCspViolation', (_source, directive) => {
			violations.push(directive);
		});
		await context.addInitScript(() => {
			document.addEventListener('securitypolicyviolation', (event) => {
				void window.recordCspViolation(event.effectiveDirective);
			});
		});
		page.on('pageerror', (error) => errors.push(error.message));
		if (prepare) await prepare(page);
		const response = await page.goto('/');
		assert.equal(response?.status(), 200);
		assert.match(await response.text(), /記録を読み込んでいます/);
		await run(page, context);
		assert.deepEqual(errors, []);
		assert.deepEqual(violations, []);
	});
}

async function seed(page, value) {
	await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [legacyKey, value]);
}

async function fillBook(page, title) {
	await page.locator('#title').fill(title);
	await page.locator('#lending').fill('貸出館');
	await page.locator('#due').fill('2028-02-29');
}

function active(page) {
	return page.getByRole('region', { name: /貸出中の本/ });
}

function returned(page) {
	return page.getByRole('region', { name: /返却済み/ });
}

async function deleteNamedBook(section, title) {
	const button = section.getByRole('button', { name: title + 'を削除', exact: true });
	button.page().once('dialog', (dialog) => void dialog.accept());
	await button.click();
}

async function seedNativeDatabase(page) {
	const fixture = '**/native-db-fixture';
	await page.route(fixture, (route) =>
		route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
	);
	await page.goto('/native-db-fixture');
	await seed(page, JSON.stringify([book('localStorage')]));
	await page.evaluate(
		({ database, entries }) =>
			new Promise((resolve, reject) => {
				const request = indexedDB.open(database, 1);
				request.onupgradeneeded = () => {
					const store = request.result.createObjectStore('books', {
						keyPath: 'sequence',
						autoIncrement: true
					});
					store.createIndex('byId', 'id', { unique: true });
					store.createIndex('byStatusAndSequence', ['loanStatus', 'sequence']);
					for (const entry of entries) store.add({ ...entry, loanStatus: Number(entry.returned) });
				};
				request.onerror = () => reject(request.error);
				request.onsuccess = () => {
					request.result.close();
					resolve();
				};
			}),
		{ database, entries: [book(8), book(3), book(5, true)] }
	);
}

inBrowser('PWAは通信を切った後も起動でき、書籍の変更を保存する', async (page, context) => {
	const manifestUrl = await page.locator('link[rel="manifest"]').evaluate((link) => link.href);
	const response = await context.request.get(manifestUrl);
	assert.ok(response.ok());
	const manifest = await response.json();
	assert.equal(manifest.display, 'standalone');
	assert.deepEqual(
		manifest.icons.map((icon) => icon.sizes),
		['192x192', '512x512']
	);
	for (const icon of manifest.icons) {
		assert.ok((await context.request.get(new URL(icon.src, manifestUrl).href)).ok());
	}
	await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
	await context.setOffline(true);
	const offline = await page.reload();
	assert.match(offline.headers()['content-security-policy'], /frame-ancestors 'none'/);
	await active(page).getByText('貸出中の本はありません。').waitFor();
	await fillBook(page, 'オフラインで登録');
	await page.getByRole('button', { name: formButton }).click();
	await active(page).getByRole('heading', { name: 'オフラインで登録' }).waitFor();

	const reopened = await context.newPage();
	await reopened.goto('/');
	await active(reopened).getByRole('heading', { name: 'オフラインで登録' }).waitFor();
	await active(reopened).getByRole('button', { name: 'オフラインで登録を編集' }).click();
	await reopened.locator('#title').fill('オフラインで編集');
	await reopened.getByRole('button', { name: '変更を保存する' }).click();
	await active(reopened).getByRole('heading', { name: 'オフラインで編集' }).waitFor();
	await active(reopened).getByRole('button', { name: '返却済みにする' }).click();
	await returned(reopened).getByRole('heading', { name: 'オフラインで編集' }).waitFor();
	await reopened.reload();
	await returned(reopened).getByRole('heading', { name: 'オフラインで編集' }).waitFor();
	await deleteNamedBook(returned(reopened), 'オフラインで編集');
	await returned(reopened).getByText('返却済みの本はありません。').waitFor();
});

inBrowser(
	'ネイティブAPI版のDBをそのまま開いて編集・追加できる',
	async (page) => {
		await active(page).getByRole('heading', { name: '貸出中の本 2 冊' }).waitFor();
		await returned(page).getByRole('heading', { name: '書籍 5', exact: true }).waitFor();
		assert.deepEqual(await active(page).locator('article h3').allTextContents(), [
			'書籍 8',
			'書籍 3'
		]);
		await active(page).getByRole('button', { name: '書籍 8を編集' }).click();
		assert.equal(
			await page
				.getByRole('button', { name: '返却先を確認', exact: true })
				.getAttribute('aria-pressed'),
			'true'
		);
		await page.locator('#title').fill('編集後の書籍 8');
		await page.getByRole('button', { name: '変更を保存する' }).click();
		await active(page).getByRole('heading', { name: '編集後の書籍 8', exact: true }).waitFor();
		await fillBook(page, 'Dexieで追加');
		await page.getByRole('button', { name: formButton }).click();
		await active(page).getByRole('heading', { name: '貸出中の本 3 冊' }).waitFor();
		await page.reload();
		await active(page).getByRole('heading', { name: 'Dexieで追加', exact: true }).waitFor();
		assert.deepEqual(await active(page).locator('article h3').allTextContents(), [
			'編集後の書籍 8',
			'書籍 3',
			'Dexieで追加'
		]);
		const nativeVersion = await page.evaluate(
			(name) =>
				new Promise((resolve, reject) => {
					const request = indexedDB.open(name);
					request.onerror = () => reject(request.error);
					request.onsuccess = () => {
						const connection = request.result;
						resolve(connection.version);
						connection.close();
					};
				}),
			database
		);
		assert.equal(nativeVersion, 1);
	},
	undefined,
	seedNativeDatabase
);

inBrowser('新規DBと登録・編集・返却・削除、確認状態、XSSの回帰', async (page) => {
	const literal = '<b>書名</b> "引用"';
	const confirmDestination = page.getByRole('button', { name: '返却先を確認', exact: true });
	await active(page).getByText('貸出中の本はありません。').waitFor();
	assert.ok(await confirmDestination.isDisabled());
	await fillBook(page, literal);
	await page.locator('#owning').fill('<b>所蔵館</b>');
	await page.locator('#destination').fill('<b>返却先</b>');
	await confirmDestination.press('Space');
	await page.getByRole('button', { name: formButton }).click();
	await active(page).getByText('返却先 確認済み').waitFor();
	await page.reload();
	await active(page).getByRole('heading', { name: literal }).waitFor();
	assert.equal(await active(page).locator('b').count(), 0);
	assert.equal(await active(page).getByText('<b>返却先</b>', { exact: true }).count(), 1);
	await page.getByRole('button', { name: literal + 'を編集' }).click();
	assert.equal(await page.locator('#title').inputValue(), literal);
	await page.locator('#destination').fill('新しい返却先');
	assert.equal(await confirmDestination.getAttribute('aria-pressed'), 'false');
	await page.getByRole('button', { name: '編集をキャンセル' }).click();
	await active(page).getByText('返却先 確認済み').waitFor();
	await page.getByRole('button', { name: literal + 'を編集' }).click();
	await page.locator('#destination').fill('新しい返却先');
	await page.getByRole('button', { name: '変更を保存する' }).click();
	await active(page).getByText('返却先 未確認').waitFor();
	await page.getByRole('button', { name: '返却済みにする' }).click();
	await returned(page).getByRole('heading', { name: literal }).waitFor();
	assert.equal(await returned(page).getByText('返却先 未確認').count(), 0);
	await page.reload();
	await returned(page).getByRole('heading', { name: literal }).waitFor();
	page.once('dialog', (dialog) => void dialog.dismiss());
	await returned(page)
		.getByRole('button', { name: literal + 'を削除' })
		.click();
	assert.equal(await returned(page).getByRole('article').count(), 1);
	await deleteNamedBook(returned(page), literal);
	await returned(page).getByText('返却済みの本はありません。').waitFor();
	for (const width of [320, 390, 1280]) {
		await page.setViewportSize({ width, height: 844 });
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
	}
});

inBrowser(
	'壊れた移行を再試行し、同時起動でも一度だけ順序どおりに取り込む',
	async (page, context) => {
		await page.getByRole('alert').filter({ hasText: '保存データを読み込めませんでした' }).waitFor();
		assert.equal(await page.evaluate((key) => localStorage.getItem(key), legacyKey), 'broken');
		const books = Array.from({ length: 42 }, (_, index) => book(index + 1, index >= 21));
		await seed(page, JSON.stringify(books));
		const second = await context.newPage();
		await Promise.all([page.reload(), second.goto('/')]);
		for (const tab of [page, second]) {
			await active(tab).getByRole('heading', { name: '貸出中の本 21 冊' }).waitFor();
			await returned(tab).getByRole('heading', { name: '返却済み 21 冊' }).waitFor();
		}
		assert.deepEqual(
			await active(page).getByRole('article').locator('h3').allTextContents(),
			books.slice(0, 20).map((entry) => entry.title)
		);
		await active(page).getByRole('button', { name: '次へ' }).click();
		await active(page).getByRole('heading', { name: '書籍 21', exact: true }).waitFor();
		assert.equal(await active(page).getByRole('article').count(), 1);
		await active(page).getByRole('button', { name: '前へ' }).click();
		await active(page).getByRole('heading', { name: '書籍 1', exact: true }).waitFor();
		assert.equal(await active(page).getByRole('article').count(), 20);
		await active(page).getByRole('button', { name: '次へ' }).click();
		await active(page).getByRole('heading', { name: '書籍 21', exact: true }).waitFor();

		await returned(page).getByRole('button', { name: '次へ' }).click();
		await returned(page).getByRole('heading', { name: '書籍 42', exact: true }).waitFor();
		await deleteNamedBook(returned(page), '書籍 42');
		await returned(page).getByRole('heading', { name: '返却済み 20 冊' }).waitFor();
		assert.equal(await returned(page).getByRole('article').count(), 20);
		await active(page).getByRole('button', { name: '返却済みにする' }).click();
		await active(page).getByRole('heading', { name: '貸出中の本 20 冊' }).waitFor();
		await returned(page).getByRole('heading', { name: '返却済み 21 冊' }).waitFor();
		assert.equal(await returned(page).locator('article h3').first().textContent(), '書籍 21');
		assert.equal(
			await page.evaluate((key) => localStorage.getItem(key), legacyKey),
			JSON.stringify(books)
		);
	},
	({ legacyKey }) => {
		if (localStorage.getItem(legacyKey) === null) localStorage.setItem(legacyKey, 'broken');
	}
);

inBrowser(
	'移行中の書込中断でスキーマと取り込みを取り消し、次回に復元する',
	async (page) => {
		await page.getByRole('alert').filter({ hasText: '保存データを読み込めませんでした' }).waitFor();
		const raw = await page.evaluate((key) => localStorage.getItem(key), legacyKey);
		assert.ok(raw);
		await page.reload();
		await active(page).getByRole('heading', { name: '貸出中の本 2 冊' }).waitFor();
		assert.equal(await active(page).getByRole('article').count(), 2);
		assert.equal(await page.evaluate((key) => localStorage.getItem(key), legacyKey), raw);
	},
	({ legacyKey }) => {
		if (localStorage.getItem(legacyKey) !== null) return;
		const entry = {
			title: '移行テスト',
			lendingLibrary: '貸出館',
			owningLibrary: '',
			returnTo: '',
			dueDate: '2028-02-29',
			returnConfirmed: false,
			returned: false
		};
		localStorage.setItem(
			legacyKey,
			JSON.stringify([
				{ ...entry, id: 'first' },
				{ ...entry, id: 'second' }
			])
		);
		const original = IDBObjectStore.prototype.add;
		IDBObjectStore.prototype.add = function (value, key) {
			const request = original.call(this, value, key);
			if (this.transaction.mode === 'versionchange' && value.id === 'second') {
				request.addEventListener('success', () => this.transaction.abort());
			}
			return request;
		};
	}
);

inBrowser(
	'接続拒否を通知し、入力を無効化する',
	async (page) => {
		await page.getByRole('alert').filter({ hasText: '保存データを読み込めませんでした' }).waitFor();
		assert.ok(await page.getByRole('button', { name: formButton }).isDisabled());
	},
	() => {
		Object.defineProperty(window, 'indexedDB', {
			get() {
				throw new DOMException('テストのため接続を拒否', 'SecurityError');
			}
		});
	}
);

inBrowser('データベース更新時に接続を閉じ、利用者へ通知する', async (page, context) => {
	await active(page).getByText('貸出中の本はありません。').waitFor();
	const second = await context.newPage();
	await second.goto('/');
	await second.evaluate(
		(database) =>
			new Promise((resolve, reject) => {
				const request = indexedDB.open(database, 2);
				request.onerror = () => reject(request.error);
				request.onsuccess = () => {
					request.result.close();
					resolve();
				};
			}),
		database
	);
	await page.getByRole('alert').filter({ hasText: 'データベースが更新されました' }).waitFor();
	assert.ok(await page.getByRole('button', { name: formButton }).isDisabled());
});

inBrowser(
	'接続の待機を通知する',
	async (page) => {
		await page
			.getByRole('alert')
			.filter({ hasText: '別のタブでデータベースが使用されています' })
			.waitFor();
		assert.ok(await page.getByRole('button', { name: formButton }).isDisabled());
	},
	({ database }) => {
		const original = IDBFactory.prototype.open;
		IDBFactory.prototype.open = function (name, version) {
			const request = original.call(this, name, version);
			if (name === database) queueMicrotask(() => request.dispatchEvent(new Event('blocked')));
			return request;
		};
	}
);

inBrowser('コミット前の中断で入力を保持し、再試行で1冊だけ保存する', async (page) => {
	await active(page).getByText('貸出中の本はありません。').waitFor();
	await page.evaluate(() => {
		const original = IDBObjectStore.prototype.add;
		IDBObjectStore.prototype.add = function (value, key) {
			const request = original.call(this, value, key);
			IDBObjectStore.prototype.add = original;
			request.addEventListener('success', () => this.transaction.abort());
			return request;
		};
	});
	await fillBook(page, '中断テスト');
	await page.getByRole('button', { name: formButton }).click();
	await page.getByRole('alert').filter({ hasText: '保存できませんでした' }).waitFor();
	assert.equal(await page.locator('#title').inputValue(), '中断テスト');
	assert.equal(await active(page).getByRole('article').count(), 0);
	await page.getByRole('button', { name: formButton }).click();
	await active(page).getByRole('heading', { name: '貸出中の本 1 冊' }).waitFor();
});

inBrowser(
	'別タブの編集を保護し、不正レコードを読み込んだら変更を停止する',
	async (page, context) => {
		await fillBook(page, '編集する本');
		await page.getByRole('button', { name: formButton }).click();
		await active(page).getByRole('heading', { name: '編集する本', exact: true }).waitFor();
		const second = await context.newPage();
		await second.goto('/');
		for (const tab of [page, second])
			await tab.getByRole('button', { name: '編集する本を編集' }).click();
		await second.locator('#title').fill('他タブで保存');
		await second.getByRole('button', { name: '変更を保存する' }).click();
		await active(second).getByRole('heading', { name: '他タブで保存' }).waitFor();
		await page.locator('#title').fill('古い下書き');
		await page.getByRole('button', { name: '変更を保存する' }).click();
		await page.getByRole('alert').filter({ hasText: '別のタブで書籍が変更されました' }).waitFor();
		assert.equal(await page.locator('#title').inputValue(), '古い下書き');
		await active(page).getByRole('heading', { name: '他タブで保存' }).waitFor();
		await page.evaluate(
			(database) =>
				new Promise((resolve, reject) => {
					const request = indexedDB.open(database);
					request.onerror = () => reject(request.error);
					request.onsuccess = () => {
						const db = request.result;
						const transaction = db.transaction('books', 'readwrite');
						transaction.objectStore('books').add({ id: 'bad', loanStatus: 0 });
						transaction.oncomplete = () => {
							db.close();
							resolve();
						};
						transaction.onabort = () => {
							db.close();
							reject(transaction.error);
						};
					};
				}),
			database
		);
		await page.reload();
		await page
			.getByRole('alert')
			.filter({ hasText: '保存データの形式が正しくありません' })
			.waitFor();
		assert.ok(await page.getByRole('button', { name: formButton }).isDisabled());
	}
);

inBrowser(
	'全冊削除のあとも旧キーから再取り込みしない',
	async (page) => {
		await page.getByRole('alert').filter({ hasText: '保存データを読み込めませんでした' }).waitFor();
		await seed(page, JSON.stringify([book(1)]));
		await page.reload();
		await active(page).getByRole('heading', { name: '書籍 1', exact: true }).waitFor();
		await deleteNamedBook(active(page), '書籍 1');
		await active(page).getByText('貸出中の本はありません。').waitFor();
		await page.reload();
		await active(page).getByText('貸出中の本はありません。').waitFor();
	},
	({ legacyKey }) => {
		if (localStorage.getItem(legacyKey) === null) localStorage.setItem(legacyKey, 'broken');
	}
);
