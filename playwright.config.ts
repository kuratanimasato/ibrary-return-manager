import { defineConfig } from '@playwright/test';

const cspDev = process.env.CSP_TEST_DEV === '1';
const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
	testDir: './tests/e2e',
	grep: cspDev ? /@csp/ : undefined,
	use: {
		baseURL,
		browserName: 'chromium',
		viewport: { width: 390, height: 844 },
		trace: 'retain-on-failure'
	},
	webServer: {
		command: cspDev
			? 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock'
			: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
		url: baseURL
	}
});
