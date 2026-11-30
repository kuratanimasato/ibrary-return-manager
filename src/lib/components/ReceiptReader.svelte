<script lang="ts">
	import { asset } from '$app/paths';
	import { onDestroy } from 'svelte';
	import type { ReceiptMessage } from '../services/receipt.worker.ts';

	let { disabled, onimport }: { disabled: boolean; onimport: (titles: string[]) => void } =
		$props();
	let files = $state<FileList>();
	let input: HTMLInputElement;
	let worker = $state.raw<Worker>();
	let lines = $state.raw<string[]>([]);
	let selected = $state<number[]>([]);
	let status = $state('');
	let timeout: ReturnType<typeof setTimeout> | undefined;

	function stop() {
		clearTimeout(timeout);
		worker?.terminate();
		worker = undefined;
	}

	onDestroy(stop);

	function clearResult() {
		stop();
		lines = [];
		selected = [];
		status = '';
	}

	function fail() {
		stop();
		status = '読み取れませんでした。接続と画像を確認して、もう一度お試しください。';
	}

	async function read() {
		const file = files?.[0];
		if (!file || disabled) return;
		clearResult();
		let current: Worker | undefined;
		try {
			current = new Worker(asset('ocr/v7/receipt-worker.js'));
			worker = current;
			status = '読み取りを準備しています。';
			timeout = setTimeout(fail, 120_000);
			current.onerror = () => {
				if (worker === current) fail();
			};
			current.onmessage = ({ data }: MessageEvent<ReceiptMessage>) => {
				if (worker !== current) return;
				if (data.kind === 'error') return fail();
				if (data.kind === 'progress') {
					status = '読み取り中 ' + Math.round(data.progress * 100) + '%';
					return;
				}
				stop();
				lines = data.lines;
				status = lines.length ? '書名に使う行を選んでください。' : '文字が見つかりませんでした。';
			};
			const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
			if (worker !== current) return;
			const png = [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
			const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
			if (!png && !jpeg) {
				stop();
				status = 'JPEGまたはPNGの画像を選んでください。';
				return;
			}
			current.postMessage(file);
		} catch {
			if (worker === current) fail();
		}
	}

	function apply() {
		const titles = lines.filter((_, index) => selected.includes(index));
		onimport(titles);
		clearResult();
		input.value = '';
		files = input.files ?? undefined;
		status = titles.length + '件の書名を取り込みました。';
	}
</script>

<fieldset {disabled}>
	<legend>レシートから書名を読み取る</legend>
	<label for="receipt-file">レシート画像（JPEG・PNG）</label>
	<input
		id="receipt-file"
		type="file"
		accept="image/jpeg,image/png"
		bind:files
		bind:this={input}
		onchange={clearResult}
	/>
	{#if worker}
		<button
			type="button"
			onclick={() => {
				clearResult();
				status = '読み取りを中止しました。';
			}}
		>
			読み取りを中止
		</button>
	{:else}
		<button type="button" disabled={!files?.length} onclick={read}>画像を読み取る</button>
	{/if}
	<p role="status">{status}</p>
	{#each lines as line, index (index)}
		<label class="candidate">
			<input type="checkbox" value={index} bind:group={selected} />{line}
		</label>
	{/each}
	{#if lines.length}
		<button type="button" disabled={!selected.length} onclick={apply}>
			選んだ行を書名に取り込む
		</button>
	{/if}
</fieldset>

<style>
	fieldset {
		min-width: 0;
		margin: 1rem 0;
		padding: 0;
		border: 0;
	}
	legend {
		font-weight: 600;
	}
	label,
	input[type='file'],
	button {
		display: block;
		margin-top: 0.5rem;
	}
	input[type='file'],
	button {
		width: 100%;
		min-height: 44px;
	}
	.candidate {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		min-height: 44px;
		overflow-wrap: anywhere;
	}
	p:empty {
		margin: 0;
	}
</style>
