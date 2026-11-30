<script lang="ts">
	import { onMount } from 'svelte';
	import { liveQuery } from 'dexie';
	import Icon from '#lib/components/Icon.svelte';
	import {
		BookConflict,
		changePreparation,
		loadPreparationBooks,
		openBooks,
		type BookDatabase
	} from '#lib/services/storage.ts';
	import type { PreparationBook } from '#lib/types/book.ts';
	import { groupActiveBooks } from '#lib/utils/return-groups.ts';

	let db: BookDatabase | undefined;
	let books = $state.raw<PreparationBook[]>();
	let error = $state('');
	let saveError = $state('');
	let busy = $state(false);
	let groups = $derived(
		groupActiveBooks(books ?? []).map((group) => ({
			...group,
			prepared: group.books.filter((book) => book.returnPrepared).length
		}))
	);

	onMount(() => {
		let disposed = false;
		let subscription: { unsubscribe(): void } | undefined;

		function stop(message: string) {
			subscription?.unsubscribe();
			db?.close();
			db = undefined;
			books = undefined;
			error = message;
		}

		async function initialize() {
			try {
				const connection = await openBooks(() => {
					if (!disposed) stop('データベースが更新されました。このページを再読み込みしてください。');
				});
				if (disposed || error) {
					connection.close();
					return;
				}
				db = connection;
				subscription = liveQuery(() => loadPreparationBooks(connection)).subscribe({
					next(records) {
						if (db === connection) books = records;
					},
					error() {
						if (db === connection)
							stop('貸出中の書籍を読み込めませんでした。ページを再読み込みしてください。');
					}
				});
			} catch {
				if (!disposed && !error)
					stop('貸出中の書籍を読み込めませんでした。ページを再読み込みしてください。');
			}
		}

		void initialize();
		return () => {
			disposed = true;
			subscription?.unsubscribe();
			db?.close();
			db = undefined;
		};
	});

	async function save(change: Parameters<typeof changePreparation>[1]) {
		const connection = db;
		if (!connection || busy) return;
		busy = true;
		saveError = '';
		try {
			await changePreparation(connection, change);
		} catch (cause) {
			if (db === connection)
				saveError =
					cause instanceof BookConflict
						? cause.message
						: 'チェック状態を保存できませんでした。もう一度お試しください。';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>返却先別一覧 | 図書館ノート</title></svelte:head>

<main id="main" tabindex="-1">
	<h1 id="return-groups" tabindex="-1"><Icon name="pin" /> 返却先別一覧</h1>
	<h2 id="return-checklist" tabindex="-1"><Icon name="checklist" /> 返却準備チェックリスト</h2>
	<p class="checklist-help">返却先が確認済みの書籍を、準備できたものからチェックできます。</p>
	{#if saveError && !error}
		<p class="warning" role="alert">{saveError}</p>
	{/if}
	{#if error}
		<p class="warning" role="alert">{error}</p>
	{:else if !books}
		<p role="status">貸出中の書籍を読み込んでいます。</p>
	{:else if groups.length === 0}
		<p role="status">貸出中の書籍はありません。</p>
	{:else}
		{#each groups as group, index (group.destination)}
			{@const destination = group.destination}
			<section class="panel" aria-labelledby={'return-group-' + index}>
				<h2 id={'return-group-' + index}>
					<Icon name={destination === null ? 'warning' : 'pin'} />
					{destination ?? '返却先未確認'}
				</h2>
				<p>貸出中 {group.books.length}冊</p>
				{#if destination === null}
					<p class="warning">返却する前に返却先を確認してください。</p>
				{:else}
					<p role="status">
						準備済み {group.prepared}冊 / 対象 {group.books.length}冊
						{#if group.prepared === group.books.length}
							<strong><Icon name="check" /> 準備完了</strong>
						{/if}
					</p>
				{/if}
				<ul>
					{#each group.books as book (book.id)}
						<li>
							{#if destination === null}
								<strong>{book.title}</strong>
							{:else}
								<label class="book-check">
									<input
										type="checkbox"
										checked={book.returnPrepared}
										aria-disabled={busy}
										onclick={(event) => {
											event.preventDefault();
											void save({ kind: 'check', book, checked: !book.returnPrepared });
										}}
									/>
									<strong>{book.title}</strong>
								</label>
							{/if}
							<p>
								返却期限 <time datetime={book.dueDate}>{book.dueDate.replaceAll('-', '/')}</time>
							</p>
						</li>
					{/each}
				</ul>
				{#if destination !== null}
					<button
						type="button"
						class="reset"
						disabled={busy || group.prepared === 0}
						onclick={() => void save({ kind: 'reset', destination, books: group.books })}
					>
						<Icon name="reset" /> チェックをリセット
					</button>
				{/if}
			</section>
		{/each}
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
	.checklist-help {
		margin-bottom: var(--gutter);
		color: var(--muted);
	}
	section {
		display: grid;
		gap: 0.75rem;
		margin-bottom: var(--gutter);
		overflow-wrap: anywhere;
	}
	ul {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding-inline-start: 1.75rem;
	}
	.book-check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
	}
	.book-check input {
		flex: none;
		accent-color: var(--green);
	}
	.reset {
		justify-self: start;
	}
	.warning {
		padding: 0.75rem 1rem;
		color: var(--warn);
		background: var(--warn-bg);
		border-inline-start: 4px solid currentColor;
	}
</style>
