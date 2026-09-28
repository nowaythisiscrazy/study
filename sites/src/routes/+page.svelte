<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Pathname } from '$app/types';
	import { ThemeToggle, type Term } from '$lib';

	type Deck = { subject: string; description: string; terms: Term[] };

	// every subject folder with a deck.json is a route, so the list builds itself
	const decks = Object.entries(
		import.meta.glob<Deck>('./*/deck.json', { eager: true, import: 'default' })
	).map(([file, deck]) => ({ path: `/${file.split('/')[1]}` as Pathname, ...deck }));
</script>

<svelte:head>
	<title>Subjects</title>
</svelte:head>

<main>
	<header>
		<h1>Subjects</h1>
		<ThemeToggle />
	</header>
	<ul>
		{#each decks as deck (deck.path)}
			<li>
				<a href={resolve(deck.path)}>
					<span class="subject">{deck.subject}</span>
					<span class="description">{deck.description}</span>
					<span class="count num">{deck.terms.length} terms</span>
				</a>
			</li>
		{/each}
	</ul>
</main>

<style>
	main {
		max-width: 880px;
		margin: 0 auto;
		padding: clamp(28px, 7vw, 72px) 20px 120px;
	}

	header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 16px;
	}

	h1 {
		font-family: var(--display);
		font-size: clamp(2.125rem, 8.5vw, 4.75rem);
		font-weight: 700;
		line-height: 0.95;
		letter-spacing: -0.04em;
	}

	ul {
		margin: 48px 0 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--hairline);
	}

	li {
		border-bottom: 1px solid var(--hairline);
	}

	a {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 4px 24px;
		padding: 22px 0;
		color: inherit;
		text-decoration: none;
	}

	.subject {
		font-family: var(--display);
		font-size: 1.75rem;
		font-weight: 650;
		letter-spacing: -0.03em;
		line-height: 1.1;
	}

	a:hover .subject {
		text-decoration: underline;
		text-decoration-thickness: 2px;
		text-underline-offset: 4px;
	}

	.description {
		grid-row: 2;
		color: var(--graphite);
	}

	.count {
		grid-row: span 2;
		align-self: center;
		color: var(--graphite);
		font-size: 0.9375rem;
	}
</style>
