<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<a class="skip-link" href="#main">本文へ移動</a>
<header>
	<div class="header-content">
		<p>図書館ノート</p>
		<nav aria-label="メインナビゲーション">
			<a href={resolve('/')} aria-current={page.route.id === '/' ? 'page' : undefined}>
				書籍管理
			</a>
			<a
				href={resolve('/calendar')}
				aria-current={page.route.id === '/calendar' ? 'page' : undefined}
			>
				カレンダー
			</a>
			<a
				href={resolve('/return-preparation')}
				aria-current={page.route.id === '/return-preparation' ? 'page' : undefined}
			>
				返却準備
			</a>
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
	p {
		color: var(--green);
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
	}
	nav a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--green);
		text-decoration: none;
	}
	nav a:hover,
	nav a[aria-current='page'] {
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
</style>
