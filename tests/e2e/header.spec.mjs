import { expect, test } from '@playwright/test';

const toggle = (page) => page.getByRole('button', { name: 'メニュー', exact: true });
const navigation = (page) => page.getByRole('navigation', { name: 'メインナビゲーション' });

test('スマートフォンでメニューを開閉し、キーボードから移動できる', async ({ page }) => {
	await page.addInitScript(() => {
		window.menuTransitions = [];
		for (const type of ['introend', 'outroend']) {
			document.addEventListener(
				type,
				(event) => {
					if (event.target.closest('#mobile-navigation')) window.menuTransitions.push(type);
				},
				true
			);
		}
	});
	await page.goto('/');
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
	await expect(navigation(page)).toHaveCount(0);
	await expect(toggle(page)).toHaveAttribute('aria-controls', 'mobile-navigation');

	await toggle(page).focus();
	await page.keyboard.press('Enter');
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
	await expect.poll(() => page.evaluate(() => window.menuTransitions)).toEqual(['introend']);
	await page.keyboard.press('Tab');
	await expect(navigation(page).getByRole('link', { name: '書籍管理' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(toggle(page)).toBeFocused();
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
	await expect
		.poll(() => page.evaluate(() => window.menuTransitions))
		.toEqual(['introend', 'outroend']);

	await toggle(page).click();
	await navigation(page).getByRole('link', { name: 'カレンダー' }).click();
	await expect(page).toHaveURL(/\/calendar$/);
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
	await expect(navigation(page)).toHaveCount(0);
});

test('動きの軽減を尊重し、PC幅ではリンクを常に表示する', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/return-preparation');
	await toggle(page).click();
	const mobileNav = page.locator('#mobile-navigation nav');
	await expect(mobileNav).toBeVisible();
	expect(await mobileNav.evaluate((nav) => nav.getAnimations().length)).toBe(0);
	await navigation(page)
		.getByRole('link', { name: '返却先別グループ・返却準備チェックリスト' })
		.click();
	await expect(page).toHaveURL(/\/return-preparation#return-groups$/);
	await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
	await expect(mobileNav).toHaveCount(0);

	await page.setViewportSize({ width: 1280, height: 800 });
	await expect(toggle(page)).toBeHidden();
	await expect(navigation(page).getByRole('link')).toHaveCount(3);
});
