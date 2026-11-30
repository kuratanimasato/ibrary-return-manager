<script lang="ts">
	import { asset } from '$app/paths';
	import { onDestroy } from 'svelte';
	import ReceiptCrop from './ReceiptCrop.svelte';
	import type {
		ReceiptExtraction,
		ReceiptFormat,
		ReceiptImport,
		ReceiptLine,
		ReceiptMessage,
		ReceiptRequest
	} from '../types/receipt.ts';
	import { isReceiptImage } from '../utils/receipt-image.ts';
	import { extractReceiptTitles } from '../utils/receipt-titles.ts';
	import { symbolOffsets, textRows, titleText } from '../utils/receipt-rows.ts';

	let { disabled, onimport }: { disabled: boolean; onimport: (receipt: ReceiptImport) => void } =
		$props();
	let files = $state<FileList>();
	let input: HTMLInputElement;
	let worker = $state.raw<Worker>();
	let lines = $state.raw<ReceiptLine[]>([]);
	let candidates = $state<{ id: number; title: string }[]>([]);
	let nextId = 0;
	let lendingLibrary = $state<string | null>(null);
	let dueDate = $state<string | null>(null);
	let includeLibrary = $state(true);
	let includeDate = $state(true);
	let printedTotal = $state<number | null>(null);
	let incomplete = $state(false);
	let manual = $state(false);
	let cropOpen = $state(false);
	let cropped = $state(false);
	let format = $state<ReceiptFormat>('auto');
	let fullTotal: number | null = null;
	const editableTitles = $derived(candidates.map(({ title }) => title.trim()).filter(Boolean));
	const mismatch = $derived(printedTotal !== null && editableTitles.length !== printedTotal);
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
		candidates = [];
		lendingLibrary = null;
		dueDate = null;
		includeLibrary = true;
		includeDate = true;
		printedTotal = null;
		incomplete = false;
		manual = false;
		cropOpen = false;
		cropped = false;
		format = 'auto';
		fullTotal = null;
		status = '';
	}

	function present(recognized: ReceiptLine[], extracted: ReceiptExtraction) {
		lines = recognized;
		selected = [];
		lendingLibrary = extracted.lendingLibrary;
		dueDate = extracted.dueDate;
		printedTotal = extracted.printedTotal;
		incomplete = extracted.incomplete;
		candidates = extracted.titles.map((title) => ({ id: nextId++, title }));
		status = candidates.length
			? '読み取った内容を確認してください。'
			: lines.length
				? '書名を抽出できませんでした。図書館の指定、読み取り範囲の指定、または認識行の手動選択をお試しください。'
				: '文字が見つかりませんでした。読み取り範囲を調整するか、撮り直した画像を選んでください。';
	}

	function selectFormat(value: string) {
		if (value !== 'auto' && value !== 'oizumi' && value !== 'ota') return;
		format = value;
		const result = extractReceiptTitles(lines, format);
		fullTotal = result.printedTotal;
		present(lines, result);
	}

	function read() {
		const file = files?.[0];
		if (!file || disabled) return;
		clearResult();
		void recognize({ image: file, psm: '6' });
	}

	function readCrop(image: Blob, source: File) {
		if (disabled || files?.[0] !== source || !cropOpen || worker) return;
		stop();
		manual = false;
		void recognize({ image, psm: '6' }, true);
	}

	async function recognize(
		request: ReceiptRequest,
		range = false,
		previous?: { lines: ReceiptLine[]; extracted: ReceiptExtraction }
	) {
		let current: Worker | undefined;
		function fail(message: string) {
			stop();
			if (previous) {
				fullTotal = previous.extracted.printedTotal;
				present(previous.lines, previous.extracted);
			} else status = message;
		}
		try {
			current = new Worker(asset('ocr/v7/receipt-worker.js'));
			worker = current;
			status = previous ? '文字の並びを変えて再解析しています。' : '読み取りを準備しています。';
			timeout = setTimeout(() => fail('読み取りが時間内に完了しませんでした。'), 120_000);
			current.onerror = () => {
				if (worker === current) fail('OCRを起動できませんでした。ページを読み込み直してください。');
			};
			current.onmessage = ({ data }: MessageEvent<ReceiptMessage>) => {
				if (worker !== current) return;
				if (data.kind === 'error') {
					fail(
						data.stage === 'initialization'
							? 'OCRの学習データを準備できませんでした。接続を確認してください。'
							: '文字認識を完了できませんでした。画像を選び直してください。'
					);
					return;
				}
				if (data.kind === 'progress') {
					status = '読み取り中 ' + Math.round(data.progress * 100) + '%';
					return;
				}
				stop();
				if (range) {
					cropped = true;
					const rows = textRows(data.lines);
					present(rows, {
						titles: rows.map((line) => titleText(line.text, symbolOffsets(line))).filter(Boolean),
						lendingLibrary: null,
						dueDate: null,
						printedTotal: fullTotal,
						incomplete: false
					});
					return;
				}
				const extracted = extractReceiptTitles(data.lines);
				if (
					!previous &&
					data.lines.length &&
					(!extracted.titles.length ||
						extracted.incomplete ||
						(extracted.printedTotal !== null && extracted.printedTotal !== extracted.titles.length))
				) {
					void recognize({ ...request, psm: '11' }, false, { lines: data.lines, extracted });
					return;
				}
				if (
					previous &&
					(extracted.titles.length < previous.extracted.titles.length ||
						(extracted.titles.length === previous.extracted.titles.length &&
							(!previous.extracted.incomplete || extracted.incomplete)))
				) {
					fullTotal = previous.extracted.printedTotal;
					present(previous.lines, previous.extracted);
				} else {
					fullTotal = extracted.printedTotal;
					present(data.lines, extracted);
				}
			};
			if (!previous && !range) {
				const supported = await isReceiptImage(request.image);
				if (worker !== current) return;
				if (!supported) {
					fail('JPEGまたはPNGの画像を選んでください。');
					return;
				}
				try {
					const decoded = await createImageBitmap(request.image);
					decoded.close();
				} catch {
					if (worker === current)
						fail('画像を開けませんでした。JPEGまたはPNGを選び直してください。');
					return;
				}
			}
			if (worker === current) current.postMessage(request);
		} catch {
			if (worker === current) fail('OCRを起動できませんでした。ページを読み込み直してください。');
		}
	}

	function addSelectedLines() {
		candidates.push(
			...lines
				.filter((_, index) => selected.includes(index))
				.map(({ text }) => ({ id: nextId++, title: text }))
		);
		selected = [];
		manual = false;
		status = '書名候補を確認してください。';
	}

	function apply(titles: string[]) {
		if (disabled || !titles.length) return;
		onimport({
			titles,
			lendingLibrary: includeLibrary ? lendingLibrary : null,
			dueDate: includeDate ? dueDate : null
		});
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
		{#if files?.[0]}
			<button type="button" aria-expanded={cropOpen} onclick={() => (cropOpen = !cropOpen)}>
				画像上で読み取り範囲を指定
			</button>
		{/if}
	{/if}
	{#if cropOpen && files?.[0]}
		{@const source = files[0]}
		{#key source}
			<ReceiptCrop
				file={source}
				disabled={disabled || !!worker}
				oncrop={(image: Blob) => readCrop(image, source)}
			/>
		{/key}
	{/if}
	<p role="status">{status}</p>
	{#if lines.length && !worker}
		{#if !cropped}
			<label for="receipt-format">レシート形式</label>
			<select
				id="receipt-format"
				value={format}
				onchange={(event) => selectFormat(event.currentTarget.value)}
			>
				<option value="auto">自動判定</option>
				<option value="oizumi">大泉町立図書館</option>
				<option value="ota">太田市立中央図書館</option>
			</select>
		{/if}
		<p aria-live="polite">
			書名候補 {editableTitles.length}冊
			{#if printedTotal !== null}／ レシート記載 {printedTotal}冊{/if}
		</p>
		{#if mismatch}
			<p class="warning" role="status">候補の冊数がレシート記載の冊数と一致しません。</p>
		{:else if printedTotal === null && candidates.length}
			<p class="warning" role="status">レシート記載の合計冊数を確認できません。</p>
		{/if}
		{#if incomplete}
			<p class="warning">書名を特定できない明細があります。レシートを確認してください。</p>
		{/if}
		{#if lendingLibrary}
			<label class="candidate">
				<input type="checkbox" bind:checked={includeLibrary} />
				貸出館 {lendingLibrary} を反映
			</label>
		{/if}
		{#if dueDate}
			<label class="candidate">
				<input type="checkbox" bind:checked={includeDate} />
				返却期限 {dueDate} を反映
			</label>
		{:else if candidates.length}
			<p class="warning">
				共通の返却期限を確認できません。返却期限は登録フォームで確認してください。
			</p>
		{/if}
		{#if lendingLibrary || dueDate}
			<p>貸出館と返却期限は、登録フォームで空欄の場合に反映します。</p>
		{/if}
		{#each candidates as candidate, index (candidate.id)}
			<label for={'receipt-title-' + candidate.id}>書名候補 {index + 1}</label>
			<input id={'receipt-title-' + candidate.id} type="text" bind:value={candidate.title} />
			<button
				type="button"
				aria-label={'書名候補 ' + (index + 1) + 'を削除'}
				onclick={() => (candidates = candidates.filter(({ id }) => id !== candidate.id))}
			>
				削除
			</button>
		{/each}
		<button type="button" onclick={() => candidates.push({ id: nextId++, title: '' })}>
			書名候補を追加
		</button>
		{#if candidates.length}
			<button type="button" disabled={!editableTitles.length} onclick={() => apply(editableTitles)}>
				一括登録フォームへ反映
			</button>
		{/if}
		<button type="button" aria-expanded={manual} onclick={() => (manual = !manual)}>
			認識行を手動で選ぶ
		</button>
		{#if manual}
			{#each lines as line, index (index)}
				<label class="candidate">
					<input type="checkbox" value={index} bind:group={selected} />{line.text}
				</label>
			{/each}
			<button type="button" disabled={!selected.length} onclick={addSelectedLines}>
				選んだ行を候補に追加
			</button>
		{/if}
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
	input[type='text'],
	select,
	button {
		display: block;
		margin-top: 0.5rem;
	}
	input[type='file'],
	input[type='text'],
	select,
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
	.warning {
		color: var(--warn);
	}
	p:empty {
		margin: 0;
	}
</style>
