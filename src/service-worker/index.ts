import { version } from '$app/env';
import { immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const home = new URL(self.registration.scope);
const cachePrefix = 'library-return-manager-svelte:' + home.pathname + ':';
const cacheName = cachePrefix + version;
const files = new Set([
	home.href,
	...immutable.map(({ path }) => new URL(path.replace(/^\//, ''), home).href),
	...['manifest.webmanifest', 'icons/book-192.png', 'icons/book-512.png'].map(
		(path) => new URL(path, home).href
	)
]);

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...files])));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const name of await caches.keys()) {
				if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name);
			}
			await self.clients.claim();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	const appNavigation =
		request.mode === 'navigate' && url.origin === home.origin && url.pathname === home.pathname;
	const cacheKey = appNavigation ? home.href : request.url;
	if (!files.has(cacheKey)) return;

	event.respondWith(
		(async () => {
			const cache = await caches.open(cacheName);
			return (await cache.match(cacheKey)) ?? fetch(request);
		})()
	);
});
