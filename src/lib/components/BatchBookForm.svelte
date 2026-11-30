<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { tick } from 'svelte';
	import type { ReceiptImport } from '#lib/types/receipt.ts';
	import ReceiptReader from './ReceiptReader.svelte';
	import Icon from './Icon.svelte';
	import { makeBook } from '#lib/services/books.ts';
	import type { Book } from '#lib/types/book.ts';
	import { bookInputSchema, LIBRARY_LIMIT, TITLE_LIMIT } from '#lib/utils/validation.ts';

	let {
		disabled,
		onsubmit
	}: {
		disabled: boolean;
		onsubmit: (books: readonly Book[]) => Promise<boolean>;
	} = $props();

	let nextId = 0;
	function newRow() {
		return { id: nextId++, title: '', owningLibrary: '', returnTo: '' };
	}

	let lendingLibrary = $state('');
	let dueDate = $state('');
	let rows = $state([newRow()]);
	let lendingError = $state('');
	let dateError = $state('');
	let rowErrors = $state.raw<string[]>([]);
	let pending = $state.raw<Book[]>();
	let saveFailed = $state(false);
	let reviewHeading = $state<HTMLHeadingElement>();
	let reviewButton = $state<HTMLButtonElement>();
	let details = $state<HTMLDetailsElement>();

	function openFromLink() {
		if (details && window.location.hash === '#batch-registration') details.open = true;
	}

	afterNavigate(openFromLink);

	async function addRow() {
		const row = newRow();
		rows.push(row);
		await tick();
		document.getElementById('batch-title-' + row.id)?.focus();
	}

	function importReceipt(receipt: ReceiptImport) {
		if (!lendingLibrary.trim() && receipt.lendingLibrary) {
			lendingLibrary = receipt.lendingLibrary;
			lendingError = '';
		}
		if (!dueDate && receipt.dueDate) {
			dueDate = receipt.dueDate;
			dateError = '';
		}
		const empty = rows.filter((row) => !row.title && !row.owningLibrary && !row.returnTo);
		for (const [index, title] of receipt.titles.entries()) {
			const row = empty[index];
			if (row) row.title = title;
			else rows.push({ ...newRow(), title });
		}
		rowErrors = [];
	}

	function removeRow(index: number) {
		rows.splice(index, 1);
		rowErrors = rowErrors.filter((_, position) => position !== index);
	}

	async function review() {
		if (disabled) return;
		lendingError = '';
		dateError = '';
		const results = rows.map(({ title, owningLibrary, returnTo }) =>
			bookInputSchema.safeParse({
				title,
				owningLibrary,
				returnTo,
				lendingLibrary,
				dueDate,
				returnConfirmed: false
			})
		);
		rowErrors = results.map((result) => {
			if (result.success) return '';
			const messages: { field: PropertyKey | undefined; message: string }[] = [];
			for (const {
				path: [field],
				message
			} of result.error.issues) {
				if (field === 'lendingLibrary') lendingError ||= message;
				else if (field === 'dueDate') dateError ||= message;
				else if (!messages.some((issue) => issue.field === field))
					messages.push({ field, message });
			}
			return messages.map(({ message }) => message).join(' ');
		});
		if (!results.every((result) => result.success)) return;

		pending = results.map((result) => makeBook(result.data));
		saveFailed = false;
		await tick();
		reviewHeading?.focus();
	}

	async function edit() {
		pending = undefined;
		await tick();
		reviewButton?.focus();
	}

	async function confirm() {
		if (disabled || !pending) return;
		saveFailed = false;
		if (await onsubmit(pending)) {
			rows = [newRow()];
			lendingLibrary = '';
			dueDate = '';
			rowErrors = [];
			await edit();
		} else {
			saveFailed = true;
		}
	}
</script>

<svelte:window onhashchange={openFromLink} />

<details class="panel" id="batch-registration" bind:this={details}>
	<summary><Icon name="stack" /> 複数の書籍を一括登録</summary>
	{#if pending}
		<h2 tabindex="-1" bind:this={reviewHeading}>{pending.length}冊の登録内容を確認</h2>
		<p>返却先はすべて未確認として登録します。</p>
		<dl>
			<dt>貸出館</dt>
			<dd>{pending[0].lendingLibrary}</dd>
			<dt>返却期限</dt>
			<dd><time datetime={pending[0].dueDate}>{pending[0].dueDate.replaceAll('-', '/')}</time></dd>
		</dl>
		<ol>
			{#each pending as book (book.id)}
				<li>
					<strong>{book.title}</strong>
					<dl>
						<dt>所蔵館</dt>
						<dd>{book.owningLibrary || '未入力'}</dd>
						<dt>返却先</dt>
						<dd>{book.returnTo || '未入力'}</dd>
					</dl>
				</li>
			{/each}
		</ol>
		{#if saveFailed}
			<p class="error" role="alert">入力内容を保持しました。もう一度登録できます。</p>
		{/if}
		<button type="button" class="primary" {disabled} onclick={confirm}>
			<Icon name="check" /> この内容で一括登録する
		</button>
		<button type="button" {disabled} onclick={edit}>入力に戻る</button>
	{:else}
		<ReceiptReader {disabled} onimport={importReceipt} />
		<form
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				void review();
			}}
		>
			<fieldset {disabled}>
				<legend>すべての書籍に共通</legend>
				<label for="batch-lending">貸出館（必須）</label>
				<input
					id="batch-lending"
					required
					maxlength={LIBRARY_LIMIT}
					bind:value={lendingLibrary}
					aria-invalid={!!lendingError}
					aria-describedby={lendingError ? 'batch-lending-error' : undefined}
				/>
				{#if lendingError}<p id="batch-lending-error" class="error" role="alert">
						{lendingError}
					</p>{/if}
				<label for="batch-due">返却期限（必須）</label>
				<input
					id="batch-due"
					type="date"
					required
					bind:value={dueDate}
					aria-invalid={!!dateError}
					aria-describedby={dateError ? 'batch-due-error' : undefined}
				/>
				{#if dateError}<p id="batch-due-error" class="error" role="alert">{dateError}</p>{/if}
			</fieldset>
			{#each rows as row, index (row.id)}
				<fieldset
					{disabled}
					aria-describedby={rowErrors[index] ? 'batch-row-error-' + row.id : undefined}
				>
					<legend>書籍 {index + 1}</legend>
					<label for={'batch-title-' + row.id}>書名（必須）</label>
					<input
						id={'batch-title-' + row.id}
						required
						maxlength={TITLE_LIMIT}
						bind:value={row.title}
					/>
					<label for={'batch-owning-' + row.id}>所蔵館（任意）</label>
					<input
						id={'batch-owning-' + row.id}
						maxlength={LIBRARY_LIMIT}
						bind:value={row.owningLibrary}
					/>
					<label for={'batch-return-' + row.id}>返却先（任意）</label>
					<input
						id={'batch-return-' + row.id}
						maxlength={LIBRARY_LIMIT}
						bind:value={row.returnTo}
					/>
					{#if rowErrors[index]}
						<p id={'batch-row-error-' + row.id} class="error" role="alert">{rowErrors[index]}</p>
					{/if}
					{#if rows.length > 1}
						<button
							type="button"
							aria-label={'書籍 ' + (index + 1) + 'を入力から外す'}
							onclick={() => removeRow(index)}
						>
							この書籍を入力から外す
						</button>
					{/if}
				</fieldset>
			{/each}
			<button type="button" {disabled} onclick={addRow}><Icon name="add" /> 書籍を追加</button>
			<button type="submit" class="primary" {disabled} bind:this={reviewButton}>
				<Icon name="checklist" /> 登録内容を確認する
			</button>
		</form>
	{/if}
</details>

<style>
	details {
		overflow-wrap: anywhere;
	}
	summary {
		display: list-item;
		align-content: center;
		min-height: 44px;
		font-weight: 600;
		cursor: pointer;
	}
	fieldset {
		min-width: 0;
		margin: 1rem 0 0;
		padding: 0;
		border: 0;
	}
	legend,
	label {
		font-weight: 600;
	}
	label {
		display: block;
		margin-top: 1rem;
	}
	input {
		display: block;
		width: 100%;
		min-width: 0;
		min-height: 44px;
		margin-top: 0.25rem;
		border: 1px solid #79877d;
		border-radius: 0.35rem;
		background: white;
		padding: 0.5rem;
	}
	button {
		width: 100%;
		margin-top: 1rem;
	}
	dl {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.35rem 1rem;
	}
	dt {
		color: var(--muted);
	}
	li + li {
		margin-top: 0.75rem;
	}
	.error {
		color: var(--warn);
	}
</style>
