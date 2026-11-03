<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { gsap } from 'gsap';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { load, save, type Deck } from './deck.svelte';
	import Rich from './Rich.svelte';
	import { plain } from './rich.svelte';
	import { seconds, shuffle } from './answers';

	let { deck }: { deck: Deck } = $props();

	type Tile = {
		id: number;
		pair: number;
		side: 'term' | 'definition';
		text: string;
		matched: boolean;
		flash: '' | 'good' | 'bad';
	};

	const PAIRS = 6;
	const PENALTY = 1000;

	// each mode is remade when the deck's scope or direction changes, so it reads them once
	const pool = untrack(() => deck.pool);
	const pairs = Math.min(PAIRS, pool.length);
	// times only compare across games of the same size
	const bestKey = untrack(() => `${deck.key}:match:${deck.scope}:${pairs}`);

	let phase = $state<'ready' | 'playing' | 'done'>('ready');
	let tiles = $state<Tile[]>([]);
	let selected = $state<number | null>(null);
	let started = 0;
	let penalty = 0;
	let elapsed = $state(0);
	let final = $state(0);
	let shown = $state(0);
	let best = $state<number | null>(load(bestKey, null));
	let record = $state(false);
	let frame = 0;

	let root = $state<HTMLElement>();
	let grid = $state<HTMLElement>();
	let plus = $state<HTMLElement>();

	function run() {
		elapsed = performance.now() - started + penalty;
		frame = requestAnimationFrame(run);
	}

	async function begin() {
		cancelAnimationFrame(frame);
		const picked = shuffle(pool).slice(0, pairs);
		tiles = shuffle(
			picked.flatMap((t, pair): Tile[] => [
				{ id: pair * 2, pair, side: 'term', text: t.term, matched: false, flash: '' },
				{ id: pair * 2 + 1, pair, side: 'definition', text: t.definition, matched: false, flash: '' }
			])
		);
		selected = null;
		penalty = 0;
		elapsed = 0;
		record = false;
		phase = 'playing';
		await tick();
		// every tile has to be on screen at once
		if (root && root.getBoundingClientRect().bottom > innerHeight) {
			root.scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
		gsap.from(grid!.children, {
			scale: 0.86,
			opacity: 0,
			duration: 0.4,
			stagger: 0.035,
			ease: 'back.out(1.7)'
		});
		started = performance.now();
		frame = requestAnimationFrame(run);
	}

	function pick(tile: Tile, el: HTMLElement) {
		if (phase !== 'playing' || tile.matched) return;
		if (selected === null || selected === tile.id) {
			selected = selected === tile.id ? null : tile.id;
			return;
		}

		const other = tiles.find((t) => t.id === selected)!;
		const otherEl = grid!.querySelector<HTMLElement>(`[data-id="${other.id}"]`)!;
		selected = null;

		if (other.pair === tile.pair) {
			tile.matched = other.matched = true;
			tile.flash = other.flash = 'good';
			gsap
				.timeline()
				.to([el, otherEl], { scale: 1.05, duration: 0.12, ease: 'power2.out' })
				.to([el, otherEl], { scale: 0.6, opacity: 0, duration: 0.3, ease: 'power2.in' });
			if (tiles.every((t) => t.matched)) finish();
		} else {
			penalty += PENALTY;
			tile.flash = other.flash = 'bad';
			gsap.fromTo([el, otherEl], { x: 0 }, { keyframes: { x: [-8, 7, -5, 3, 0] }, duration: 0.4 });
			gsap.fromTo(plus!, { y: 0, opacity: 1 }, { y: -24, opacity: 0, duration: 0.9, ease: 'power2.out' });
			setTimeout(() => {
				for (const t of [tile, other]) if (t.flash === 'bad') t.flash = '';
			}, 450);
		}
	}

	function finish() {
		cancelAnimationFrame(frame);
		final = performance.now() - started + penalty;
		elapsed = final;
		if (best === null || final < best) {
			record = best !== null;
			best = final;
			save(bestKey, final);
		}
		// the last pair gets to disappear before the result takes its place
		setTimeout(() => {
			phase = 'done';
			const count = { value: 0 };
			gsap.to(count, {
				value: final,
				duration: 0.9,
				ease: 'power2.out',
				onUpdate: () => (shown = count.value)
			});
		}, 420);
	}

	/** long definitions shrink to fit their tile */
	function size(tile: Tile): string {
		const n = plain(tile.text).length;
		if (tile.side === 'term') return n > 28 ? '1rem' : '1.125rem';
		return n < 80 ? '0.9375rem' : n < 140 ? '0.875rem' : '0.8125rem';
	}

	onMount(() => () => cancelAnimationFrame(frame));
</script>

<div class="match" bind:this={root}>
	{#if phase === 'ready'}
		<div class="panel" in:fly={{ y: 14, duration: 300 }}>
			<p class="how">
				Match each {deck.noun.one} with its {deck.noun.back}. Wrong pairs add a second.
			</p>
			<button class="primary" onclick={begin}>Start game</button>
			{#if best !== null}
				<p class="caption">Best <span class="num">{seconds(best)}</span>s</p>
			{/if}
		</div>
	{:else if phase === 'playing'}
		<div class="hud">
			<button class="icon" title="Start over" aria-label="Start over" onclick={begin}>
				<RotateCcw size={18} />
			</button>
			<p class="clock">
				<span class="num">{seconds(elapsed)}</span>
				<span class="plus num" bind:this={plus} aria-hidden="true">+1</span>
			</p>
		</div>
		<div class="grid" bind:this={grid}>
			{#each tiles as tile (tile.id)}
				<button
					data-id={tile.id}
					class="tile {tile.side}"
					class:selected={selected === tile.id}
					class:good={tile.flash === 'good'}
					class:bad={tile.flash === 'bad'}
					class:matched={tile.matched}
					style:--size={size(tile)}
					onclick={(e) => pick(tile, e.currentTarget)}><Rich text={tile.text} gloss={false} /></button
				>
			{/each}
		</div>
	{:else}
		<div class="panel" in:fly={{ y: 14, duration: 300 }}>
			<div>
				<p class="figure" class:record>{seconds(shown)}<small>s</small></p>
				{#if record}
					<p class="caption">New best</p>
				{:else if best !== null && best !== final}
					<p class="caption">Best <span class="num">{seconds(best)}</span>s</p>
				{/if}
			</div>
			<button class="primary" onclick={begin}>Play again</button>
		</div>
	{/if}
</div>

<style>
	.match {
		scroll-margin-top: 16px;
	}

	.hud {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 16px;
	}

	.clock {
		position: relative;
		font-family: var(--display);
		font-size: 1.75rem;
		font-weight: 700;
		letter-spacing: -0.03em;
	}

	.plus {
		position: absolute;
		right: 0;
		top: -6px;
		font-size: 1rem;
		color: var(--bad);
		opacity: 0;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		grid-auto-rows: minmax(128px, auto);
		gap: 12px;
	}

	.tile {
		display: grid;
		place-items: center;
		padding: 14px 16px;
		border: 2px solid transparent;
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-low);
		font-size: var(--size);
		line-height: 1.35;
		text-align: center;
		user-select: none;
		transition:
			border-color 0.12s,
			background-color 0.12s,
			translate 0.15s;
	}

	.tile.term {
		font-family: var(--display);
		font-weight: 650;
		letter-spacing: -0.01em;
	}

	.tile:hover {
		border-color: var(--hairline);
	}

	.tile.selected {
		background: var(--highlight);
		color: var(--on-highlight);
		translate: 0 -3px;
	}

	.tile.good {
		border-color: var(--good);
		background: var(--good-soft);
	}

	.tile.bad {
		border-color: var(--bad);
		background: var(--bad-soft);
	}

	.tile.matched {
		pointer-events: none;
	}

	@media (max-width: 640px) {
		.hud {
			margin-bottom: 8px;
		}

		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			grid-auto-rows: minmax(96px, auto);
			gap: 8px;
		}

		/* six rows have to fit a phone screen, so the text steps down a size */
		.tile {
			padding: 8px 10px;
			font-size: calc(var(--size) * 0.9);
			line-height: 1.3;
		}
	}
</style>
