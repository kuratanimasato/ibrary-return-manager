<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import type { Book } from '#lib/types/book.ts';
	import {
		dayLabel,
		monthCells,
		monthLabel,
		shiftMonth,
		todayInTokyo,
		weekdays
	} from '#lib/utils/calendar.ts';

	let { books }: { books: readonly Book[] } = $props();
	let today = $state(todayInTokyo());
	let selected = $state(todayInTokyo());
	let month = $derived(selected.slice(0, 7));
	let previous = $derived(shiftMonth(month, -1));
	let next = $derived(shiftMonth(month, 1));
	let cells = $derived(monthCells(month));
	let byDate = $derived.by(() => {
		const dates: Partial<Record<string, Book[]>> = {};
		for (const book of books) (dates[book.dueDate] ??= []).push(book);
		return dates;
	});
	let selectedBooks = $derived(byDate[selected] ?? []);
	let hasPlans = $derived(cells.some((date) => date !== null && byDate[date] !== undefined));

	function refreshToday() {
		today = todayInTokyo();
	}

	onMount(() => {
		const timer = window.setInterval(refreshToday, 15_000);
		return () => window.clearInterval(timer);
	});

	function goToToday() {
		refreshToday();
		selected = today;
	}
</script>

<svelte:window onfocus={refreshToday} />
<svelte:document onvisibilitychange={refreshToday} />

<section class="panel calendar" aria-labelledby="calendar-month">
	<h2 id="calendar-month" aria-live="polite">{monthLabel(month)}</h2>
	<nav aria-label="表示する月">
		<button
			type="button"
			disabled={previous === month}
			onclick={() => (selected = previous + '-01')}
		>
			<Icon name="previous" /> 前月
		</button>
		<button type="button" onclick={goToToday}>今月に戻る</button>
		<button type="button" disabled={next === month} onclick={() => (selected = next + '-01')}>
			翌月 <Icon name="next" />
		</button>
	</nav>
	<div class="days">
		{#each weekdays as weekday (weekday)}
			<span class="weekday" aria-hidden="true">{weekday}</span>
		{/each}
		{#each cells as date, index (date ?? index)}
			{#if date}
				{@const count = byDate[date]?.length ?? 0}
				{@const overdue = count > 0 && date < today}
				<button
					type="button"
					class={['day', { overdue }]}
					aria-label={`${dayLabel(date)} 返却予定${count}冊${overdue ? ' 期限超過' : ''}`}
					aria-current={date === today ? 'date' : undefined}
					aria-pressed={date === selected}
					onclick={() => (selected = date)}
				>
					<span>{Number(date.slice(8))}</span>
					{#if date === today}<small>今日</small>{/if}
					{#if count > 0}
						<small class="return-count"><Icon name="return" /> {count}冊</small>
					{/if}
					{#if overdue}<small>超過</small>{/if}
				</button>
			{:else}
				<span aria-hidden="true"></span>
			{/if}
		{/each}
	</div>
	{#if !hasPlans}<p class="empty">この月に返却予定はありません。</p>{/if}
</section>

<section class="panel details" aria-labelledby="selected-day">
	<h2 id="selected-day" aria-live="polite">
		{dayLabel(selected)}の返却予定 <small>{selectedBooks.length}冊</small>
	</h2>
	{#if selectedBooks.length}
		<ul>
			{#each selectedBooks as book (book.id)}
				<li>
					<h3>{book.title}</h3>
					<dl>
						<dt>返却先</dt>
						<dd><strong>{book.returnTo.trim() || '未入力・要確認'}</strong></dd>
						<dt>返却期限</dt>
						<dd>
							<time datetime={book.dueDate}>{book.dueDate.replaceAll('-', '/')}</time>
							{#if book.dueDate < today}<strong class="overdue">期限超過</strong>{/if}
						</dd>
					</dl>
					{#if book.returnConfirmed}
						<p class="confirmed"><Icon name="check" /> 返却先 確認済み</p>
					{:else}
						<p class="warning">
							<strong><Icon name="warning" /> 返却先 未確認</strong><br />
							返却する前に必ず確認してください。
						</p>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">この日に返却予定はありません。</p>
	{/if}
</section>

<style>
	.calendar,
	.details {
		display: grid;
		gap: 0.75rem;
	}
	.details {
		margin-top: var(--gutter);
		overflow-wrap: anywhere;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.days {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 0.25rem;
	}
	.weekday {
		text-align: center;
		color: var(--muted);
	}
	.day {
		display: grid;
		align-content: start;
		justify-items: center;
		padding: 0.2rem 0.1rem;
		border-color: var(--line);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.day small {
		max-width: 100%;
	}
	.return-count {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		column-gap: 0.15rem;
	}
	.day[aria-pressed='true'] {
		border-color: var(--green);
		box-shadow: inset 0 0 0 1px var(--green);
	}
	.day[aria-current='date'] {
		font-weight: 700;
	}
	.overdue {
		color: var(--warn);
		background: var(--warn-bg);
	}
	ul {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding-inline-start: 1.25rem;
	}
	li + li {
		padding-top: 0.75rem;
		border-top: 1px solid var(--line);
	}
	dl {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.35rem 1rem;
		margin-block: 0.5rem;
	}
	dt,
	.empty {
		color: var(--muted);
	}
	.confirmed {
		color: var(--green);
	}
	.warning {
		padding: 0.6rem 0.85rem;
		border-inline-start: 3px solid currentColor;
		color: var(--warn);
		background: var(--warn-bg);
	}
</style>
