<script lang="ts">
	const paths = {
		books: 'M4 5h4v14H4z M10 5h4v14h-4z M16 6l3-1 4 13-3 1z',
		calendar: 'M4 5h16v15H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2',
		checklist: 'M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12l2 2 4-4 M8 17h7',
		pin: 'M19 10c0 4-7 10-7 10S5 14 5 10a7 7 0 1 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
		stack: 'm3 8 9-5 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
		add: 'M12 5v14 M5 12h14',
		edit: 'm4 20 5-1L20 8l-4-4L5 15l-1 5z M13 7l4 4',
		trash: 'M4 6h16 M9 6V3h6v3 M6 6l1 14h10l1-14 M10 10v6 M14 10v6',
		return: 'M8 8l-4 4 4 4 M4 12h12a4 4 0 0 0 0-8',
		check: 'm5 12 4 4L19 6',
		warning: 'M12 3 2 20h20L12 3z M12 9v5 M12 17v.1',
		reset: 'M4 5v5h5 M4 10a8 8 0 1 1 1 7',
		previous: 'm14 6-6 6 6 6',
		next: 'm10 6 6 6-6 6',
		menu: 'M4 6h16 M4 12h16 M4 18h16',
		close: 'm6 6 12 12 M18 6 6 18'
	} as const;

	let { name }: { name: keyof typeof paths } = $props();
</script>

<svg
	viewBox="0 0 24 24"
	width="24"
	height="24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	<path d={paths[name]} />
</svg>

<style>
	svg {
		display: inline-block;
		width: 1.2em;
		height: 1.2em;
		flex: none;
		vertical-align: -0.2em;
	}
</style>
