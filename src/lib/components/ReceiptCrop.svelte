<script lang="ts">
	import { onMount } from 'svelte';
	import { isReceiptImage } from '../utils/receipt-image.ts';
	let { file, disabled, oncrop }: { file: File; disabled: boolean; oncrop: (image: Blob) => void } =
		$props();

	let canvas: HTMLCanvasElement;
	let bitmap = $state.raw<ImageBitmap>();
	let left = $state<number | undefined>(0);
	let top = $state<number | undefined>(0);
	let right = $state<number | undefined>(100);
	let bottom = $state<number | undefined>(100);
	let error = $state('');
	let encoding = $state(false);
	let drag: { x: number; y: number; pointer: number } | undefined;
	const valid = $derived(
		left !== undefined &&
			top !== undefined &&
			right !== undefined &&
			bottom !== undefined &&
			left >= 0 &&
			top >= 0 &&
			right <= 100 &&
			bottom <= 100 &&
			left < right &&
			top < bottom &&
			(left > 0 || top > 0 || right < 100 || bottom < 100)
	);

	onMount(() => {
		let active = true;
		void isReceiptImage(file)
			.then((valid) => {
				if (!valid) throw new Error('Unsupported receipt image');
				return createImageBitmap(file);
			})
			.then(
				(image) => {
					if (active) bitmap = image;
					else image.close();
				},
				() => {
					if (active) error = '画像を表示できません。JPEGまたはPNGを選び直してください。';
				}
			);
		return () => {
			active = false;
			bitmap?.close();
		};
	});

	$effect(() => {
		if (!bitmap) return;
		const context = canvas.getContext('2d');
		if (!context) return;
		const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));
		canvas.width = width;
		canvas.height = height;
		context.drawImage(bitmap, 0, 0, width, height);
		if (!valid) return;
		context.strokeStyle = '#18503d';
		context.lineWidth = 3;
		context.strokeRect(
			(left! * width) / 100,
			(top! * height) / 100,
			((right! - left!) * width) / 100,
			((bottom! - top!) * height) / 100
		);
	});

	function point(event: PointerEvent) {
		const bounds = canvas.getBoundingClientRect();
		const percent = (value: number, size: number) =>
			Math.round(Math.max(0, Math.min(100, (value / size) * 100)));
		return {
			x: percent(event.clientX - bounds.left, bounds.width),
			y: percent(event.clientY - bounds.top, bounds.height)
		};
	}

	function start(event: PointerEvent) {
		if (disabled || encoding || !bitmap || !event.isPrimary || event.button !== 0) return;
		drag = { ...point(event), pointer: event.pointerId };
		canvas.setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.pointer) return;
		const { x, y } = point(event);
		left = Math.min(x, drag.x);
		right = Math.max(x, drag.x);
		top = Math.min(y, drag.y);
		bottom = Math.max(y, drag.y);
	}

	function finish(event: PointerEvent) {
		move(event);
		if (drag?.pointer === event.pointerId) drag = undefined;
	}

	function crop() {
		const image = bitmap;
		if (!image || disabled || encoding || !valid) return;
		const x = Math.floor((left! / 100) * image.width);
		const y = Math.floor((top! / 100) * image.height);
		const width = Math.ceil((right! / 100) * image.width) - x;
		const height = Math.ceil((bottom! / 100) * image.height) - y;
		const output = document.createElement('canvas');
		output.width = width;
		output.height = height;
		const context = output.getContext('2d');
		if (!context) {
			error = '画像の範囲を切り出せませんでした。';
			return;
		}
		error = '';
		encoding = true;
		try {
			context.drawImage(image, x, y, width, height, 0, 0, width, height);
			output.toBlob((blob) => {
				encoding = false;
				if (blob) oncrop(blob);
				else error = '画像の範囲を切り出せませんでした。';
			}, 'image/png');
		} catch {
			encoding = false;
			error = '画像の範囲を切り出せませんでした。';
		}
	}
</script>

<fieldset disabled={disabled || encoding}>
	<legend>書名の読み取り範囲</legend>
	<p>画像をドラッグするか、上下左右の位置を画像全体に対する割合で指定してください。</p>
	<canvas
		bind:this={canvas}
		aria-label="読み取り範囲を指定するレシート画像"
		onpointerdown={start}
		onpointermove={move}
		onpointerup={finish}
		onpointercancel={() => (drag = undefined)}
		hidden={!bitmap}
	></canvas>
	{#if bitmap}
		<label>左（%） <input type="number" min="0" max="100" bind:value={left} /></label>
		<label>上（%） <input type="number" min="0" max="100" bind:value={top} /></label>
		<label>右（%） <input type="number" min="0" max="100" bind:value={right} /></label>
		<label>下（%） <input type="number" min="0" max="100" bind:value={bottom} /></label>
		<button type="button" disabled={!valid} onclick={crop}>指定した範囲を読み取る</button>
	{/if}
	{#if error}<p role="alert">{error}</p>{/if}
</fieldset>

<style>
	fieldset {
		min-width: 0;
		margin: 0.75rem 0;
	}
	canvas {
		width: 100%;
		height: auto;
		touch-action: none;
	}
	label {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		margin: 0.25rem 0.5rem 0.25rem 0;
	}
	input {
		min-height: 44px;
		width: 5rem;
	}
	button {
		display: block;
		width: 100%;
		margin-top: 0.5rem;
	}
	p[role='alert'] {
		color: var(--warn);
	}
</style>
