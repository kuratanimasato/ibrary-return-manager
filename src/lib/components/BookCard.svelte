<script lang="ts">
	import Icon from './Icon.svelte';
	import type { Book } from '#lib/types/book.ts';
	let {
		book,
		disabled,
		onedit,
		onreturn,
		onremove
	}: {
		book: Book;
		disabled: boolean;
		onedit: (book: Book) => void;
		onreturn: (book: Book) => void;
		onremove: (book: Book) => void;
	} = $props();
</script>

<article class="panel" class:book-card={!book.returned} class:returned-card={book.returned}>
	<h3>{book.title}</h3>
	{#if !book.returned}
		<p>
			返却期限 <strong>
				<time datetime={book.dueDate}>{book.dueDate.replaceAll('-', '/')}</time>
			</strong>
		</p>
		<dl>
			<dt>貸出館</dt>
			<dd>{book.lendingLibrary}</dd>
			<dt>所蔵館</dt>
			<dd>{book.owningLibrary || '未入力'}</dd>
			<dt>返却先</dt>
			<dd><strong>{book.returnTo || '未入力・要確認'}</strong></dd>
		</dl>
		{#if book.returnConfirmed}
			<p class="confirmed"><Icon name="check" /> 返却先 確認済み</p>
		{:else}
			<p class="warning">
				<strong><Icon name="warning" /> 返却先 未確認</strong><br />
				返却する前に必ず確認してください。
			</p>
		{/if}
	{/if}
	<div class="actions">
		{#if !book.returned}
			<button type="button" {disabled} class="primary" onclick={() => onreturn(book)}>
				<Icon name="return" /> 返却済みにする
			</button>
			<button
				type="button"
				{disabled}
				aria-label={book.title + 'を編集'}
				onclick={() => onedit(book)}
			>
				<Icon name="edit" /> 編集
			</button>
		{/if}
		<button
			type="button"
			{disabled}
			aria-label={book.title + 'を削除'}
			onclick={() => onremove(book)}
		>
			<Icon name="trash" /> 削除
		</button>
	</div>
</article>

<style>
	article {
		display: grid;
		gap: 0.75rem;
		overflow-wrap: anywhere;
	}
	dl {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.35rem 1rem;
	}
	dt {
		color: var(--muted);
	}
	.warning,
	.confirmed {
		padding: 0.6rem 0.85rem;
		border-inline-start: 3px solid currentColor;
	}
	.warning {
		background: var(--warn-bg);
		color: var(--warn);
	}
	.confirmed {
		background: #e5efe7;
		color: var(--green);
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
</style>
