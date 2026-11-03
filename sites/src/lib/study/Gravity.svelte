<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { gsap } from 'gsap';
	import { load, save, type Deck, type Term } from './deck.svelte';
	import Rich from './Rich.svelte';
	import { grade, shuffle } from './answers';

	let { deck }: { deck: Deck } = $props();

	const LIVES = 3;
	// a definition takes a while to read, so the first level falls slowly
	const FIRST_FALL = 17000;
	const FASTEST_FALL = 6000;
	const PER_LEVEL = 5;

	// each mode is remade when the deck's scope or direction changes, so it reads them once
	const { pool, bestKey } = untrack(() => ({
		pool: deck.pool,
		bestKey: `${deck.key}:gravity:${deck.scope}`
	}));

	// `copy` is the pause after a miss, until the right answer has been typed out once
	let phase = $state<'ready' | 'playing' | 'copy' | 'over'>('ready');
	let score = $state(0);
	let level = $state(1);
	let lives = $state(LIVES);
	let best = $state(load(bestKey, 0));
	let record = $state(false);
	let item = $state.raw<Term | null>(null);
	let typed = $state('');

	let hits = 0;
	let fall = FIRST_FALL;
	let progress = 0;
	let travel = 0;
	let last = 0;
	let frame = 0;
	let bag: Term[] = [];
	let missed: Term[] = [];
	let sinceMiss = 0;

	let root = $state<HTMLElement>();
	let arena = $state<HTMLElement>();
	let rock = $state<HTMLElement>();
	let input = $state<HTMLInputElement>();
	let scoreEl = $state<HTMLElement>();

	function draw(): Term {
		// a missed term comes back a couple of items later, while it's still fresh
		if (missed.length && sinceMiss >= 2) {
			sinceMiss = 0;
			return missed.shift()!;
		}
		sinceMiss += 1;
		if (!bag.length) bag = shuffle(pool);
		return bag.pop()!;
	}

	async function spawn() {
		item = draw();
		typed = '';
		progress = 0;
		await tick();
		if (!arena || !rock) return;
		travel = arena.clientHeight - rock.offsetHeight - 4;
		gsap.set(rock, {
			x: Math.random() * Math.max(0, arena.clientWidth - rock.offsetWidth),
			y: 0,
			scale: 1,
			opacity: 1
		});
		gsap.from(rock, { opacity: 0, scale: 0.92, duration: 0.3, ease: 'power2.out' });
		input?.focus();
		last = performance.now();
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(step);
	}

	function step(now: number) {
		// frames stop in a background tab; coming back shouldn't lurch ahead
		progress += Math.min(50, now - last) / fall;
		last = now;
		gsap.set(rock!, { y: Math.min(1, progress) * travel });
		if (progress >= 1) return crash();
		frame = requestAnimationFrame(step);
	}

	function shake(el: HTMLElement | undefined) {
		if (el) gsap.fromTo(el, { x: 0 }, { keyframes: { x: [-9, 8, -5, 3, 0] }, duration: 0.4 });
	}

	function submit() {
		if (!item) return;
		if (grade(typed, item.term) === 'wrong') return shake(input);

		if (phase === 'copy') {
			if (lives === 0) return over();
			phase = 'playing';
			return spawn();
		}
		if (phase !== 'playing') return;

		cancelAnimationFrame(frame);
		hits += 1;
		// quicker answers are worth more
		score += 10 * level + Math.round((1 - progress) * 10 * level);
		if (scoreEl) gsap.fromTo(scoreEl, { scale: 1.25 }, { scale: 1, duration: 0.45, ease: 'back.out(3)' });
		if (hits % PER_LEVEL === 0) {
			level += 1;
			fall = Math.max(FASTEST_FALL, fall * 0.86);
		}
		typed = '';
		gsap.to(rock!, { scale: 1.15, opacity: 0, duration: 0.25, ease: 'power2.out', onComplete: spawn });
	}

	function crash() {
		cancelAnimationFrame(frame);
		lives -= 1;
		missed.push(item!);
		shake(arena);
		phase = 'copy';
		typed = '';
		tick().then(() => input?.focus());
	}

	function over() {
		phase = 'over';
		record = score > best;
		if (record) {
			best = score;
			save(bestKey, score);
		}
	}

	function begin() {
		score = 0;
		level = 1;
		lives = LIVES;
		hits = 0;
		fall = FIRST_FALL;
		bag = [];
		missed = [];
		sinceMiss = 0;
		record = false;
		phase = 'playing';
		spawn();
		tick().then(() => {
			// the ground and the answer box both have to stay in view
			if (root && root.getBoundingClientRect().bottom > innerHeight) {
				root.scrollIntoView({ behavior: 'smooth', block: 'end' });
			}
		});
	}

	onMount(() => () => cancelAnimationFrame(frame));
</script>

<div class="gravity" bind:this={root}>
	{#if phase === 'ready'}
		<div class="panel" in:fly={{ y: 14, duration: 300 }}>
			<p class="how">Type the term before its definition hits the ground.</p>
			<button class="primary" onclick={begin}>Start game</button>
			{#if best}
				<p class="caption">Best <span class="num">{best}</span></p>
			{/if}
		</div>
	{:else if phase === 'over'}
		<div class="panel" in:fly={{ y: 14, duration: 300 }}>
			<div>
				<p class="figure" class:record>{score}</p>
				<p class="caption">
					{#if record}New best{:else}Best <span class="num">{best}</span>{/if}
				</p>
			</div>
			<button class="primary" onclick={begin}>Play again</button>
		</div>
	{:else}
		<div class="hud">
			<span class="lives" role="img" aria-label="{lives} of {LIVES} lives left">
				{#each { length: LIVES }, i (i)}
					<i class:lost={i >= lives}></i>
				{/each}
			</span>
			<span class="level">Level <span class="num">{level}</span></span>
			<span class="score num" bind:this={scoreEl}>{score}</span>
		</div>

		<div class="arena" class:crashed={phase === 'copy'} bind:this={arena}>
			{#if item}
				<div class="rock" bind:this={rock}>
					<p><Rich text={item.definition} gloss={false} /></p>
				</div>
			{/if}
		</div>

		<form
			class="entry"
			onsubmit={(e) => {
				e.preventDefault();
				submit();
			}}
		>
			{#if phase === 'copy' && item}
				<p class="answer" in:fly={{ y: 8, duration: 220 }}><Rich text={item.term} gloss={false} /></p>
			{/if}
			<input
				bind:this={input}
				bind:value={typed}
				placeholder={phase === 'copy' ? 'Type it out to keep going' : 'Type the term'}
				aria-label="Your answer"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
			/>
		</form>
	{/if}
</div>

<style>
	.gravity {
		scroll-margin-bottom: 16px;
	}

	.hud {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		margin-bottom: 12px;
		font-family: var(--display);
		font-weight: 600;
	}

	.lives {
		display: flex;
		gap: 6px;
	}

	.lives i {
		width: 12px;
		height: 12px;
		border-radius: 3px;
		background: var(--ink);
		transition:
			background-color 0.2s,
			transform 0.3s;
	}

	.lives i.lost {
		background: transparent;
		box-shadow: inset 0 0 0 1.5px var(--hairline);
		transform: scale(0.8);
	}

	.level {
		color: var(--graphite);
	}

	.score {
		justify-self: end;
		font-size: 1.75rem;
		font-weight: 700;
		letter-spacing: -0.03em;
	}

	.arena {
		position: relative;
		height: clamp(360px, 56vh, 500px);
		overflow: hidden;
		border-radius: 6px 6px 0 0;
		background: color-mix(in srgb, var(--ink) 4%, transparent);
		box-shadow: inset 0 -4px var(--ink);
		transition: box-shadow 0.2s;
	}

	.arena.crashed {
		box-shadow: inset 0 -4px var(--bad);
	}

	.rock {
		position: absolute;
		top: 0;
		left: 0;
		width: min(340px, 86%);
		padding: 14px 18px;
		border-radius: 4px;
		background: var(--paper);
		box-shadow:
			inset 0 3px var(--margin),
			var(--shadow-card);
		font-size: 0.9375rem;
		line-height: 1.45;
	}

	.arena.crashed .rock {
		background: var(--bad-soft);
	}

	.entry {
		display: grid;
		gap: 10px;
		margin-top: 14px;
	}

	.answer {
		font-family: var(--display);
		font-size: 1.5rem;
		font-weight: 650;
		letter-spacing: -0.02em;
	}

	.entry input {
		width: 100%;
		height: 56px;
		padding: 0 18px;
		border: 1.5px solid var(--hairline);
		border-radius: 6px;
		background: var(--paper);
		font-size: 1.1875rem;
		outline: none;
	}

	.entry input:focus {
		border-color: var(--ink);
	}
</style>
