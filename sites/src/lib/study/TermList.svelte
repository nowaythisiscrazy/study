<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { day, spell, type Deck, type Term } from './deck.svelte';
	import Rich from './Rich.svelte';
	import { plain } from './rich.svelte';

	let {
		deck,
		ready,
		onpick
	}: { deck: Deck; ready: boolean; onpick: (term: string) => void } = $props();

	let filter = $state<'all' | 'starred'>('all');
	const shown = $derived(
		filter === 'starred' ? deck.terms.filter((t) => deck.starred.has(t.term)) : deck.terms
	);
	const studied = $derived(new Set(deck.pool.map((t) => t.term)));

	// dates are the viewer's local days, which prerendering can't know, so they wait for the browser
	const posted = (t: Term) => (ready && t.added ? day(t.added) : '');
</script>

<section class="terms">
	<header>
		<h2>{deck.noun.heading} <span class="num">{deck.terms.length}</span></h2>
		<div class="segments" role="radiogroup" aria-label="Show">
			<button role="radio" aria-checked={filter === 'all'} onclick={() => (filter = 'all')}
				>All</button
			>
			<button role="radio" aria-checked={filter === 'starred'} onclick={() => (filter = 'starred')}>
				Starred <span class="num">{deck.starred.size}</span>
			</button>
		</div>
	</header>

	{#if shown.length}
		<ul>
			{#each shown as t, i (t.term)}
				{#if posted(t) && (i === 0 || posted(t) !== posted(shown[i - 1]))}
					<li class="posted">{spell(posted(t))}</li>
				{/if}
				<li class="entry" class:outside={ready && !studied.has(t.term)}>
					<button class="row" title="Open in flashcards" onclick={() => onpick(t.term)}>
						<span class="term"><Rich text={t.term} /></span>
						<span class="definition"><Rich text={t.definition} /></span>
					</button>
					<button
						class="star"
						aria-label="Star {plain(t.term)}"
						aria-pressed={deck.starred.has(t.term)}
						onclick={() => deck.toggleStar(t.term)}
					>
						<Star size={18} />
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">Star {deck.noun.many} to study them on their own.</p>
	{/if}
</section>

<style>
	.terms {
		margin-top: 104px;
	}

	header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 16px;
	}

	h2 {
		font-family: var(--display);
		font-size: 1.625rem;
		font-weight: 700;
		letter-spacing: -0.025em;
	}

	h2 span {
		margin-left: 6px;
		color: var(--graphite);
		font-weight: 500;
	}

	ul {
		margin: 20px 0 0;
		padding: 0;
		list-style: none;
		border-bottom: 1px solid var(--hairline);
	}

	/* the day a run of terms was posted, set in the margin above it */
	.posted {
		padding: 28px 0 8px;
		font-family: var(--display);
		font-size: 0.875rem;
		font-weight: 600;
		color: var(--graphite);
	}

	.posted:first-child {
		padding-top: 4px;
	}

	.entry {
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: start;
		border-top: 1px solid var(--hairline);
		transition: opacity 0.2s;
	}

	/* outside the current study settings */
	.entry.outside {
		opacity: 0.4;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 5fr);
		gap: 28px;
		padding: 18px 12px 18px 0;
		text-align: left;
	}

	.term {
		font-family: var(--display);
		font-size: 1.0625rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 1.35;
	}

	.definition {
		line-height: 1.55;
	}

	.row:hover .term {
		text-decoration: underline;
		text-decoration-thickness: 1.5px;
		text-underline-offset: 3px;
	}

	.star {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		margin-top: 9px;
		border-radius: 50%;
		color: var(--graphite);
		opacity: 0.55;
		transition:
			opacity 0.15s,
			transform 0.15s;
	}

	.entry:hover .star,
	.star:focus-visible,
	.star[aria-pressed='true'] {
		opacity: 1;
	}

	.star[aria-pressed='true'] {
		color: var(--ink);
	}

	.star[aria-pressed='true'] :global(svg) {
		fill: var(--highlight);
	}

	.star:active {
		transform: scale(0.88);
	}

	.empty {
		margin-top: 20px;
		padding: 28px 0;
		border-top: 1px solid var(--hairline);
		color: var(--graphite);
	}

	@media (max-width: 640px) {
		.row {
			grid-template-columns: 1fr;
			gap: 4px;
		}
	}
</style>
