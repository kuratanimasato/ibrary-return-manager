<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Icon from './Icon.svelte';
	import type { Book, BookInput } from '#lib/types/book.ts';
	import { newDraft } from '#lib/services/books.ts';
	import { LIBRARY_LIMIT, TITLE_LIMIT } from '#lib/utils/validation.ts';

	let {
		initial,
		disabled,
		onsubmit,
		oncancel
	}: {
		initial?: Book;
		disabled: boolean;
		onsubmit: (input: BookInput) => void;
		oncancel: () => void;
	} = $props();
	let draft = $state(newDraft(untrack(() => initial)));
	let titleInput: HTMLInputElement;
	onMount(() => {
		if (initial) titleInput.focus();
	});

	function changeDestination(value: string) {
		draft.returnTo = value;
		draft.returnConfirmed = false;
	}
</script>

<section class="panel" aria-labelledby="form-title">
	<h2 id="form-title">{initial ? '書籍を編集' : '書籍を登録'}</h2>
	<form
		onsubmit={(event) => {
			event.preventDefault();
			onsubmit(draft);
		}}
	>
		<fieldset {disabled}>
			<label for="title">書名 <small>必須</small></label>
			<input
				id="title"
				required
				maxlength={TITLE_LIMIT}
				bind:this={titleInput}
				bind:value={draft.title}
			/>
			<label for="lending">貸出館 <small>必須</small></label>
			<input id="lending" required maxlength={LIBRARY_LIMIT} bind:value={draft.lendingLibrary} />
			<label for="owning">所蔵館 <small>任意</small></label>
			<input id="owning" maxlength={LIBRARY_LIMIT} bind:value={draft.owningLibrary} />
			<label for="due">返却期限 <small>必須</small></label>
			<input id="due" type="date" required bind:value={draft.dueDate} />
			<label for="destination">返却先 <small>任意</small></label>
			<input
				id="destination"
				maxlength={LIBRARY_LIMIT}
				value={draft.returnTo}
				oninput={(e) => changeDestination(e.currentTarget.value)}
				aria-describedby="return-help"
			/>
			<button
				type="button"
				class="confirm"
				disabled={!draft.returnTo.trim()}
				aria-pressed={draft.returnConfirmed}
				aria-describedby="return-help"
				onclick={() => (draft.returnConfirmed = !draft.returnConfirmed)}
			>
				<Icon name={draft.returnConfirmed ? 'check' : 'pin'} />
				返却先を確認
				<span aria-hidden="true">
					（{draft.returnConfirmed ? '確認済み' : '未確認'}）
				</span>
			</button>
			<p id="return-help">返却先を入力すると確認できます。入力を変更すると未確認に戻ります。</p>
			<button type="submit" class="primary">
				<Icon name={initial ? 'check' : 'add'} />
				{initial ? '変更を保存する' : '書籍を登録する'}
			</button>
			{#if initial}<button type="button" onclick={oncancel}>編集をキャンセル</button>{/if}
		</fieldset>
	</form>
</section>

<style>
	fieldset {
		min-width: 0;
		padding: 0;
		border: 0;
		margin: 0;
	}
	label {
		display: block;
		margin-top: 1rem;
		font-weight: 600;
	}
	small {
		margin-left: 0.35rem;
		color: var(--muted);
		font-weight: 400;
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
	.confirm[aria-pressed='true'] {
		background: #e5efe7;
	}
	#return-help {
		margin-top: 0.25rem;
		font-size: 0.85rem;
		color: var(--muted);
	}
	button {
		margin-top: 1rem;
		width: 100%;
	}
</style>
