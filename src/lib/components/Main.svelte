<script lang="ts">
	import { onMount } from 'svelte';
	import BookForm from './BookForm.svelte';
	import BookList from './BookList.svelte';
	import BatchBookForm from './BatchBookForm.svelte';
	import Icon from './Icon.svelte';
	import type { Book, BookInput } from '#lib/types/book.ts';
	import { makeBook } from '#lib/services/books.ts';
	import {
		addBook,
		addBooks,
		BookConflict,
		changeBook,
		loadOverview,
		loadPage,
		openBooks
	} from '#lib/services/storage.ts';
	import type { BookDatabase, BookPage } from '#lib/services/storage.ts';

	type ListState = BookPage & { count: number; history: number[] };
	let active = $state.raw<ListState>({ books: [], next: null, count: 0, history: [0] });
	let returned = $state.raw<ListState>({ books: [], next: null, count: 0, history: [0] });
	let db: BookDatabase | undefined;
	let phase = $state<'loading' | 'ready' | 'failed'>('loading');
	let busy = $state(false);
	let editing = $state.raw<Book>();
	let formVersion = $state(0);
	let notice = $state('');
	let error = $state('');

	function stop(message: string) {
		db?.close();
		db = undefined;
		phase = 'failed';
		error = message;
	}

	async function refresh(connection: BookDatabase) {
		let activeHistory = active.history;
		let returnedHistory = returned.history;
		while (db === connection) {
			const overview = await loadOverview(
				connection,
				activeHistory.at(-1) ?? 0,
				returnedHistory.at(-1) ?? 0
			);
			if (db !== connection) return;
			const activeEmpty = !overview.active.books.length && activeHistory.length > 1;
			const returnedEmpty = !overview.returned.books.length && returnedHistory.length > 1;
			if (activeEmpty || returnedEmpty) {
				if (activeEmpty) activeHistory = activeHistory.slice(0, -1);
				if (returnedEmpty) returnedHistory = returnedHistory.slice(0, -1);
				continue;
			}
			active = { ...overview.active, count: overview.activeCount, history: activeHistory };
			returned = { ...overview.returned, count: overview.returnedCount, history: returnedHistory };
			return;
		}
	}

	onMount(() => {
		let disposed = false;
		async function initialize() {
			try {
				const connection = await openBooks(() => {
					if (!disposed) stop('データベースが更新されました。このページを再読み込みしてください。');
				});
				if (disposed) {
					connection.close();
					return;
				}
				db = connection;
				await refresh(connection);
				if (db === connection) phase = 'ready';
			} catch (cause) {
				if (disposed || phase === 'failed') return;
				const detail = cause instanceof Error ? cause.message : '';
				stop('保存データを読み込めませんでした。' + detail);
			}
		}
		void initialize();
		return () => {
			disposed = true;
			db?.close();
			db = undefined;
		};
	});

	async function turnPage(isReturned: boolean, forward: boolean) {
		const connection = db;
		if (!connection || busy) return;
		const list = isReturned ? returned : active;
		if (forward && list.next === null) return;
		const history =
			forward && list.next !== null ? [...list.history, list.next] : list.history.slice(0, -1);
		if (!history.length) return;
		busy = true;
		error = '';
		try {
			const page = await loadPage(connection, isReturned, history.at(-1) ?? 0);
			if (db !== connection) return;
			if (!page.books.length && history.length > 1) {
				await refresh(connection);
				return;
			}
			const next = { ...page, count: list.count, history };
			if (isReturned) returned = next;
			else active = next;
		} catch {
			if (db === connection)
				error = '一覧を読み込めませんでした。記録を確認するには再読み込みしてください。';
		} finally {
			busy = false;
		}
	}

	async function persist(
		operation: (connection: BookDatabase) => Promise<void>,
		message: string,
		reset: boolean
	): Promise<boolean> {
		const connection = db;
		if (!connection || busy) return false;
		busy = true;
		notice = '';
		error = '';
		try {
			await operation(connection);
			if (db !== connection) return true;
			if (reset) openForm();
			notice = message;
			try {
				await refresh(connection);
			} catch {
				if (db === connection)
					stop('保存は完了しました。一覧を更新できなかったため、再読み込みしてください。');
			}
			return true;
		} catch (cause) {
			if (db !== connection) return false;
			if (cause instanceof BookConflict) {
				error = cause.message;
				try {
					await refresh(connection);
				} catch {
					if (db === connection) stop('最新の一覧を読み込めませんでした。再読み込みしてください。');
				}
			} else {
				error = '保存できませんでした。ブラウザーの保存設定や空き容量を確認してください。';
			}
			return false;
		} finally {
			busy = false;
		}
	}

	function submitBatch(books: readonly Book[]) {
		return persist(
			(connection) => addBooks(connection, books),
			books.length + '冊を一括登録しました。',
			false
		);
	}

	function openForm(book?: Book) {
		editing = book;
		formVersion += 1;
	}

	function submit(draft: BookInput) {
		if (busy || !db) return;
		const previous = editing;
		try {
			const book = makeBook(draft, previous);
			void persist(
				(connection) =>
					previous
						? changeBook(connection, previous, { kind: 'edit', book })
						: addBook(connection, book),
				previous ? '書籍を更新しました。' : '書籍を登録しました。',
				true
			);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : '入力内容を確認してください。';
			notice = '';
		}
	}

	function finishReturn(book: Book) {
		void persist(
			(connection) => changeBook(connection, book, { kind: 'return' }),
			'返却済みに変更しました。',
			editing?.id === book.id
		);
	}

	function remove(book: Book) {
		if (
			busy ||
			!db ||
			!window.confirm('「' + book.title + '」を削除しますか？この操作は取り消せません。')
		)
			return;
		void persist(
			(connection) => changeBook(connection, book, { kind: 'delete' }),
			'書籍を削除しました。',
			editing?.id === book.id
		);
	}
</script>

<main id="main" tabindex="-1">
	<h1><Icon name="books" /> 貸出・返却管理</h1>
	<p class="intro">
		貸出館・所蔵館・返却先は異なる場合があります。返却前に図書館の案内を確認してください。
	</p>
	<p role="status">{notice}</p>
	<p role="alert">{error}</p>
	<div class="workspace">
		<div class="registration">
			{#key formVersion}
				<BookForm
					initial={editing}
					disabled={phase !== 'ready' || busy}
					onsubmit={submit}
					oncancel={() => openForm()}
				/>
			{/key}
			<BatchBookForm disabled={phase !== 'ready' || busy} onsubmit={submitBatch} />
		</div>
		{#if phase === 'ready'}
			<BookList
				{active}
				{returned}
				disabled={busy}
				onpage={(status: boolean, forward: boolean) => void turnPage(status, forward)}
				onedit={openForm}
				onreturn={finishReturn}
				onremove={remove}
			/>
		{:else if phase === 'loading'}
			<p>記録を読み込んでいます。</p>
		{/if}
	</div>
</main>

<style>
	main {
		max-width: var(--width);
		margin: auto;
		padding: 2rem var(--gutter);
	}
	h1 {
		font-size: clamp(1.8rem, 5vw, 2.5rem);
		color: var(--green);
	}
	.intro {
		margin: 0.75rem 0 1.75rem;
		color: var(--muted);
	}
	.workspace {
		display: grid;
		align-items: start;
		gap: var(--gutter);
	}
	.registration {
		display: grid;
		min-width: 0;
		gap: var(--gutter);
	}
	[role='alert']:not(:empty),
	[role='status']:not(:empty) {
		margin-bottom: 1rem;
		padding: 0.75rem 1rem;
		background: #e5efe7;
		border-inline-start: 4px solid var(--green);
	}
	[role='alert']:not(:empty) {
		color: var(--warn);
		background: var(--warn-bg);
		border-color: currentColor;
	}
	@media (min-width: 720px) {
		.workspace {
			grid-template-columns: minmax(16rem, 0.85fr) minmax(0, 1.4fr);
		}
	}
</style>
