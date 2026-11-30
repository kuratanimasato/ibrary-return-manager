<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ReturnCalendar from '#lib/components/ReturnCalendar.svelte';
	import { loadActiveBooks, openBooks, type BookDatabase } from '#lib/services/storage.ts';
	import type { Book } from '#lib/types/book.ts';

	let books = $state.raw<Book[]>();
	let error = $state('');

	onMount(() => {
		let db: BookDatabase | undefined;
		let disposed = false;

		async function initialize() {
			try {
				db = await openBooks(() => {
					if (disposed) return;
					books = undefined;
					error = 'データベースが更新されました。このページを再読み込みしてください。';
				});
				if (disposed || error) {
					db.close();
					return;
				}
				const records = await loadActiveBooks(db);
				if (!disposed && !error) books = records;
			} catch {
				db?.close();
				if (!disposed && !error)
					error = '返却予定を読み込めませんでした。ページを再読み込みしてください。';
			}
		}

		void initialize();
		return () => {
			disposed = true;
			db?.close();
		};
	});
</script>

<svelte:head><title>返却期限カレンダー | 図書館ノート</title></svelte:head>

<main id="main" tabindex="-1">
	<h1><Icon name="calendar" /> 返却期限カレンダー</h1>
	{#if error}
		<p class="error" role="alert">{error}</p>
	{:else if books}
		<ReturnCalendar {books} />
	{:else}
		<p role="status">返却予定を読み込んでいます。</p>
	{/if}
</main>

<style>
	main {
		max-width: var(--width);
		margin: auto;
		padding: 2rem var(--gutter);
	}
	h1 {
		margin-bottom: var(--gutter);
		font-size: clamp(1.8rem, 5vw, 2.5rem);
		color: var(--green);
	}
	.error {
		padding: 0.75rem 1rem;
		color: var(--warn);
		background: var(--warn-bg);
		border-inline-start: 4px solid currentColor;
	}
</style>
