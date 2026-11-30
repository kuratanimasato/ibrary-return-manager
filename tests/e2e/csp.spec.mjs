import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';

const dev = process.env.CSP_TEST_DEV === '1';

test('HTTPのCSPヘッダーと通常の画面起動 @csp', async ({ page, request }) => {
	const viteConnected = dev
		? page.waitForEvent('console', {
				predicate: (message) => message.text() === '[vite] connected.'
			})
		: undefined;
	const violations = [];
	await page.exposeFunction('recordCspViolation', (directive) => violations.push(directive));
	await page.addInitScript(() => {
		document.addEventListener('securitypolicyviolation', (event) => {
			void window.recordCspViolation(event.effectiveDirective);
		});
	});
	const response = await page.goto('/');
	const header = response.headers()['content-security-policy'];
	expect(header).toBeTruthy();
	const directives = new Map(
		header
			.split(';')
			.map((entry) => entry.trim().split(/\s+/))
			.map(([name, ...values]) => [name, values])
	);
	for (const name of [
		'default-src',
		'script-src',
		'style-src',
		'img-src',
		'font-src',
		'connect-src',
		'form-action',
		'worker-src'
	]) {
		expect(directives.get(name)).toContain("'self'");
	}
	for (const name of ['object-src', 'frame-src', 'frame-ancestors', 'base-uri']) {
		expect(directives.get(name)).toEqual(["'none'"]);
	}
	expect(directives.get('script-src')).not.toContain("'unsafe-inline'");
	expect(header).not.toMatch(/'unsafe-eval'|\b(?:data|blob):|\*/);
	const nonce = directives.get('script-src').find((value) => value.startsWith("'nonce-"));
	expect(nonce).toBeTruthy();
	const second = await request.get('/');
	expect(second.headers()['content-security-policy']).not.toContain(nonce);
	if (dev) {
		expect(directives.get('style-src')).toContain("'unsafe-inline'");
		await viteConnected;
	} else {
		expect(header).not.toMatch(/'unsafe-inline'|\bwss?:/);
	}
	await expect(page.getByRole('button', { name: '書籍を登録する' })).toBeEnabled();
	await expect(page.locator('.app-mount')).toHaveCSS('display', 'contents');
	const announcer = page.locator('#svelte-announcer');
	await expect(announcer).toHaveAttribute('aria-live', 'assertive');
	await expect(announcer).toHaveCSS('clip-path', 'inset(50%)');
	if (!dev) await expect(announcer).not.toHaveAttribute('style');
	expect(violations).toEqual([]);
});

test('未許可のスクリプト、通信、埋め込みを遮断する @csp', async ({ page, context }) => {
	const paths = [];
	const external = createServer((request, response) => {
		paths.push(request.url);
		response.setHeader('Access-Control-Allow-Origin', '*');
		if (request.url === '/script.js') {
			response.setHeader('Content-Type', 'text/javascript');
			response.end('document.documentElement.dataset.externalProbe = "ran"');
		} else {
			response.setHeader('Content-Type', 'text/html');
			response.end('<!doctype html><title>別オリジンでのCSP検証</title>');
		}
	});
	external.listen(0, '127.0.0.1');
	try {
		await once(external, 'listening');
		const origin = 'http://127.0.0.1:' + external.address().port;
		const violations = [];
		await page.exposeFunction('recordCspViolation', (directive, blockedURI) => {
			violations.push({ directive, blockedURI });
		});
		await page.addInitScript(() => {
			document.addEventListener('securitypolicyviolation', (event) => {
				void window.recordCspViolation(event.effectiveDirective, event.blockedURI);
			});
		});
		const appUrl = (await page.goto('/')).url();
		await expect(page.getByRole('button', { name: '書籍を登録する' })).toBeEnabled();
		await page.evaluate(async (origin) => {
			const inline = document.createElement('script');
			inline.textContent = 'document.documentElement.dataset.inlineProbe = "ran"';
			document.body.append(inline);
			const button = document.createElement('button');
			button.setAttribute('onclick', 'document.documentElement.dataset.eventProbe = "ran"');
			document.body.append(button);
			button.click();
			const script = document.createElement('script');
			script.src = origin + '/script.js';
			document.body.append(script);
			await fetch(origin + '/probe').catch(() => {});
		}, origin);

		const session = await context.newCDPSession(page);
		const evaluation = await session.send('Runtime.evaluate', {
			expression: 'globalThis.eval("1 + 1")',
			allowUnsafeEvalBlockedByCSP: false
		});
		expect(evaluation.exceptionDetails?.exception?.className).toBe('EvalError');
		await expect
			.poll(() => violations.map((event) => event.directive))
			.toEqual(
				expect.arrayContaining(['script-src-elem', 'script-src-attr', 'connect-src', 'script-src'])
			);
		expect(violations.filter((event) => event.directive === 'script-src-elem')).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ blockedURI: 'inline' }),
				expect.objectContaining({ blockedURI: expect.stringContaining(origin) })
			])
		);
		expect(paths).not.toContain('/script.js');
		expect(paths).not.toContain('/probe');
		for (const attribute of ['data-inline-probe', 'data-event-probe', 'data-external-probe']) {
			expect(await page.locator('html').getAttribute(attribute)).toBeNull();
		}

		const outside = await context.newPage();
		await outside.goto(origin);
		const blockedFrame = outside.waitForEvent('console', {
			predicate: (message) => message.text().includes('frame-ancestors')
		});
		await outside.evaluate((appUrl) => {
			const frame = document.createElement('iframe');
			frame.src = appUrl;
			document.body.append(frame);
		}, appUrl);
		expect((await blockedFrame).type()).toBe('error');
	} finally {
		await new Promise((resolve, reject) =>
			external.close((error) => (error ? reject(error) : resolve()))
		);
	}
});
