<script lang="ts">
	import BookCard from './BookCard.svelte';
	import Icon from './Icon.svelte';
	import type { BookPage } from '#lib/services/storage.ts';
	import type { Book } from '#lib/types/book.ts';
	type ListState = BookPage & { count: number; history: number[] };
	let {
		active,
		returned,
		disabled,
		onpage,
		onedit,
		onreturn,
		onremove
	}: {
		active: ListState;
		returned: ListState;
		disabled: boolean;
		onpage: (returned: boolean, forward: boolean) => void;
		onedit: (book: Book) => void;
		onreturn: (book: Book) => void;
		onremove: (book: Book) => void;
	} = $props();
</script>

{#snippet navigation(list: ListState, isReturned: boolean, label: string)}
	{#if list.next !== null || list.history.length > 1}
		<nav aria-label={label}>
			<button
				type="button"
				disabled={disabled || list.history.length === 1}
				onclick={() => onpage(isReturned, false)}
			>
				<Icon name="previous" /> 前へ
			</button>
			<p aria-live="polite">{list.history.length} ページ</p>
			<button
				type="button"
				disabled={disabled || list.next === null}
				onclick={() => onpage(isReturned, true)}
			>
				次へ <Icon name="next" />
			</button>
		</nav>
	{/if}
{/snippet}

<div class="lists">
	<section aria-labelledby="active-heading">
		<h2 id="active-heading">貸出中の本 <small>{active.count} 冊</small></h2>
		{#each active.books as book (book.id)}
			<BookCard {book} {disabled} {onedit} {onreturn} {onremove} />
		{:else}
			<p class="panel">貸出中の本はありません。</p>
		{/each}
		{@render navigation(active, false, '貸出中のページ')}
	</section>
	<section aria-labelledby="returned-heading">
		<h2 id="returned-heading">返却済み <small>{returned.count} 冊</small></h2>
		{#each returned.books as book (book.id)}
			<BookCard {book} {disabled} {onedit} {onreturn} {onremove} />
		{:else}
			<p>返却済みの本はありません。</p>
		{/each}
		{@render navigation(returned, true, '返却済みのページ')}
	</section>
</div>

<style>
	.lists {
		display: grid;
		gap: 2rem;
		min-width: 0;
	}
	section {
		display: grid;
		gap: 0.8rem;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
	h2 {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	small,
	p {
		color: var(--muted);
	}
	small {
		font-size: 0.9rem;
	}
</style>
