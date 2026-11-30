<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import { prefersReducedMotion } from 'svelte/motion';
	import { slide } from 'svelte/transition';
	import Icon from './Icon.svelte';

	let menuOpen = $state(false);
	let menuButton = $state<HTMLButtonElement>();

	afterNavigate(() => {
		menuOpen = false;
	});

	function closeOnEscape(event: KeyboardEvent) {
		if (!menuOpen || event.defaultPrevented || event.key !== 'Escape') return;
		menuOpen = false;
		menuButton?.focus();
	}

	function closeOnCurrentLink(event: MouseEvent & { currentTarget: HTMLAnchorElement }) {
		if (
			!menuOpen ||
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		const { pathname, search } = event.currentTarget;
		if (pathname === window.location.pathname && search === window.location.search) {
			menuOpen = false;
			menuButton?.focus();
		}
	}
</script>

<svelte:window onkeydown={closeOnEscape} />

{#snippet navigationLinks()}
	<a
		href={resolve('/')}
		aria-current={page.route.id === '/' && page.url.hash !== '#batch-registration'
			? 'page'
			: undefined}
		onclick={closeOnCurrentLink}
	>
		<Icon name="books" />
		書籍管理
	</a>
	<a
		href={resolve('/calendar')}
		aria-current={page.route.id === '/calendar' ? 'page' : undefined}
		onclick={closeOnCurrentLink}
	>
		<Icon name="calendar" />
		カレンダー
	</a>
	<a
		href={resolve('/return-preparation#return-groups')}
		aria-current={page.route.id === '/return-preparation' ? 'location' : undefined}
		onclick={closeOnCurrentLink}
	>
		<Icon name="checklist" />
		返却先別グループ・返却準備チェックリスト
	</a>
{/snippet}

<a class="skip-link" href="#main">本文へ移動</a>
<header>
	<div class="header-content">
		<p class="app-title">
			<img src={asset('icons/book-192.png')} alt="" width="32" height="32" />
			図書館ノート
		</p>
		<button
			type="button"
			class="menu-toggle"
			aria-expanded={menuOpen}
			aria-controls="mobile-navigation"
			bind:this={menuButton}
			onclick={() => (menuOpen = !menuOpen)}
		>
			<Icon name={menuOpen ? 'close' : 'menu'} />
			メニュー
		</button>
		<div id="mobile-navigation">
			{#if menuOpen}
				<nav
					aria-label="メインナビゲーション"
					transition:slide={{ duration: prefersReducedMotion.current ? 0 : 200 }}
				>
					{@render navigationLinks()}
				</nav>
			{/if}
		</div>
		<nav class="desktop-navigation" aria-label="メインナビゲーション">
			{@render navigationLinks()}
		</nav>
	</div>
</header>

<style>
	header {
		border-bottom: 1px solid var(--line);
		background: var(--paper);
	}
	.header-content {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		column-gap: var(--gutter);
		max-width: var(--width);
		margin: auto;
		padding: 0.9rem var(--gutter);
	}
	.app-title {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--green);
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	.menu-toggle {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-inline-start: auto;
	}
	#mobile-navigation {
		flex-basis: 100%;
		min-width: 0;
	}
	#mobile-navigation nav {
		display: grid;
		padding-top: 0.75rem;
	}
	.desktop-navigation {
		display: none;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 44px;
		color: var(--green);
		text-decoration: none;
	}
	nav a:hover,
	nav a[aria-current] {
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.skip-link {
		position: absolute;
		left: var(--gutter);
		transform: translateY(-150%);
		padding: 0.7rem;
		background: var(--paper);
	}
	.skip-link:focus {
		transform: none;
	}
	@media (min-width: 720px) {
		.menu-toggle,
		#mobile-navigation {
			display: none;
		}
		.desktop-navigation {
			display: flex;
			flex-wrap: wrap;
			gap: 0.75rem;
		}
	}
</style>
