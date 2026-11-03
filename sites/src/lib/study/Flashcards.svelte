<script module lang="ts">
	// the card drops onto the desk once per visit, not on every mode switch
	let entered = false;
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { gsap } from 'gsap';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import Shuffle from '@lucide/svelte/icons/shuffle';
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import Star from '@lucide/svelte/icons/star';
	import { load, save, type Deck } from './deck.svelte';
	import Rich from './Rich.svelte';
	import { plain } from './rich.svelte';
	import { shuffle } from './answers';

	let { deck, focus = $bindable(null) }: { deck: Deck; focus?: string | null } = $props();

	type Mark = 'known' | 'learning';
	type Saved = {
		order: string[];
		review: string[] | null;
		index: number;
		shuffled: boolean;
		tracking: boolean;
		marks: [string, Mark][];
	};

	// how far a card has to be dragged before letting go sends it off
	const THROW = 110;
	const PLAY_EVERY = 2600;

	// each mode is remade when the deck's scope or direction changes, so it reads them once
	const { key, pool } = untrack(() => ({ key: `${deck.key}:cards:${deck.scope}`, pool: deck.pool }));
	const byTerm = new Map(pool.map((t) => [t.term, t]));
	const saved = load<Partial<Saved>>(key, {});

	/** the saved order minus terms that are gone, plus any added since, in deck order */
	function reconcile(keys: string[] = []): string[] {
		const kept = keys.filter((k) => byTerm.has(k));
		const seen = new Set(kept);
		return [...kept, ...pool.map((t) => t.term).filter((k) => !seen.has(k))];
	}

	let order = $state(reconcile(saved.order));
	/** a round over just the cards that were still being learned */
	let review = $state(saved.review?.filter((k) => byTerm.has(k)) ?? null);
	let shuffled = $state(saved.shuffled ?? false);
	let tracking = $state(saved.tracking ?? false);
	/** this round's sorting, oldest first so it can be undone */
	let marks = $state<[string, Mark][]>(saved.marks?.filter(([k]) => byTerm.has(k)) ?? []);

	const round = $derived((review?.length ? review : order).map((k) => byTerm.get(k)!));
	let index = $state(Math.min(saved.index ?? 0, untrack(() => round.length)));
	const done = $derived(index >= round.length);
	const card = $derived(round[Math.min(index, round.length - 1)]);
	const known = $derived(marks.filter(([, m]) => m === 'known').length);
	// tracking counts what's been sorted; paging counts the card in hand
	const progress = $derived(
		done ? 1 : (tracking ? marks.length : index + 1) / Math.max(1, round.length)
	);
	const learning = $derived(marks.length - known);

	let turns = $state(0);
	const flipped = $derived(turns % 2 === 1);
	let busy = false;
	let playing = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	let cardEl = $state<HTMLElement>();
	let flipper = $state<HTMLElement>();
	let tintKnown = $state<HTMLElement>();
	let tintLearning = $state<HTMLElement>();
	let knownEl = $state<HTMLElement>();
	let learningEl = $state<HTMLElement>();
	let ring = $state<SVGCircleElement>();

	$effect(() => {
		save(key, { order, review, index, shuffled, tracking, marks });
	});

	/** short terms get the card to themselves; long ones step down to stay on a line or two */
	function fit(text: string): string {
		if (text.length <= 14) return 'clamp(2.25rem, 7vw, 3.75rem)';
		if (text.length <= 28) return 'clamp(2rem, 5.5vw, 3rem)';
		return 'clamp(1.625rem, 4.2vw, 2.25rem)';
	}

	function flip() {
		if (done || busy) return;
		turns += 1;
		// always turning the same way reads as one card being turned over and over
		gsap.to(flipper!, { rotationX: turns * 180, duration: 0.55, ease: 'power3.inOut' });
	}

	function faceUp() {
		turns = 0;
		if (flipper) gsap.set(flipper, { rotationX: 0 });
	}

	function tint(amount: number) {
		if (!tintKnown || !tintLearning) return;
		gsap.set(tintKnown, { opacity: Math.min(1, Math.max(0, amount)) });
		gsap.set(tintLearning, { opacity: Math.min(1, Math.max(0, -amount)) });
	}

	/** swaps the card while it's out of sight: out one side, in from the other */
	function slide(direction: 1 | -1, update: () => void) {
		if (busy) return;
		busy = true;
		gsap
			.timeline({ onComplete: () => (busy = false) })
			.to(cardEl!, {
				x: -direction * 70,
				rotation: -direction * 2,
				opacity: 0,
				duration: 0.16,
				ease: 'power2.in'
			})
			.add(() => {
				update();
				faceUp();
			})
			.fromTo(
				cardEl!,
				{ x: direction * 70, y: 0, rotation: direction * 2, opacity: 0 },
				{ x: 0, rotation: 0, opacity: 1, duration: 0.34, ease: 'power3.out' }
			);
	}

	/** throws the card off toward `direction`, then deals the next one */
	function toss(direction: 1 | -1, update: () => void) {
		if (busy) return;
		busy = true;
		gsap
			.timeline({ onComplete: () => (busy = false) })
			.to(cardEl!, {
				x: direction * Math.min(innerWidth * 0.75, 680),
				y: '+=40',
				rotation: direction * 18,
				opacity: 0,
				duration: 0.34,
				ease: 'power2.in'
			})
			.add(() => {
				update();
				faceUp();
				tint(0);
			})
			.fromTo(
				cardEl!,
				{ x: 0, y: 22, rotation: 0, scale: 0.94, opacity: 0 },
				{ y: 0, scale: 1, opacity: 1, duration: 0.36, ease: 'back.out(1.7)' }
			);
	}

	function settle() {
		tint(0);
		gsap.to(cardEl!, { x: 0, y: 0, rotation: 0, duration: 0.7, ease: 'elastic.out(1, 0.6)' });
	}

	function nudge() {
		gsap.fromTo(cardEl!, { x: 0 }, { keyframes: { x: [10, -6, 3, 0] }, duration: 0.35 });
	}

	function next() {
		if (!done) slide(1, () => (index += 1));
	}

	function prev() {
		if (index === 0) return nudge();
		if (done) {
			index -= 1;
			faceUp();
		} else {
			slide(-1, () => (index -= 1));
		}
	}

	function bump(el: HTMLElement | undefined) {
		if (el) gsap.fromTo(el, { scale: 1.3 }, { scale: 1, duration: 0.5, ease: 'back.out(3)' });
	}

	function mark(result: Mark, direction: 1 | -1 = result === 'known' ? 1 : -1) {
		if (done || busy) return;
		const term = card.term;
		toss(direction, () => {
			marks = [...marks, [term, result]];
			index += 1;
			bump(result === 'known' ? knownEl : learningEl);
		});
	}

	function undo() {
		if (!marks.length || busy) return;
		const back = () => {
			marks = marks.slice(0, -1);
			index -= 1;
		};
		if (done) {
			back();
			faceUp();
		} else {
			slide(-1, back);
		}
	}

	function restart(subset: string[] | null = null) {
		stopPlaying();
		review = subset;
		index = 0;
		marks = [];
		faceUp();
	}

	function keepReviewing() {
		const missed = new Set(marks.filter(([, m]) => m === 'learning').map(([k]) => k));
		const subset = round.map((t) => t.term).filter((k) => missed.has(k));
		restart(shuffled ? shuffle(subset) : subset);
	}

	/** changing how the deck runs starts it over from the first card */
	function reset(change: () => void) {
		stopPlaying();
		const apply = () => {
			change();
			review = null;
			index = 0;
			marks = [];
		};
		if (done || busy) {
			apply();
			faceUp();
		} else {
			slide(1, apply);
		}
	}

	function toggleShuffle() {
		reset(() => {
			shuffled = !shuffled;
			order = shuffled ? shuffle(order) : pool.map((t) => t.term);
		});
	}

	function stopPlaying() {
		playing = false;
		clearTimeout(timer);
	}

	function togglePlay() {
		if (playing) return stopPlaying();
		if (done) restart();
		playing = true;
		const step = () => {
			timer = setTimeout(() => {
				if (!playing || done) return stopPlaying();
				if (!flipped) flip();
				else next();
				step();
			}, PLAY_EVERY);
		};
		step();
	}

	function jump(term: string) {
		focus = null;
		stopPlaying();
		const at = order.indexOf(term);
		if (at < 0) return;
		const apply = () => {
			// a jump lands outside any sorting round
			tracking = false;
			review = null;
			marks = [];
			index = at;
		};
		if (done) {
			apply();
			faceUp();
		} else {
			slide(1, apply);
		}
	}

	$effect(() => {
		const term = focus;
		if (term) untrack(() => jump(term));
	});

	// dragging: a tap flips, a throw sorts (when tracking) or pages
	let drag: {
		id: number;
		x: number;
		y: number;
		lastX: number;
		lastT: number;
		v: number;
		moved: boolean;
	} | null = null;

	function down(e: PointerEvent) {
		if (busy || e.button !== 0 || (e.target as Element).closest('button')) return;
		drag = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			lastX: e.clientX,
			lastT: e.timeStamp,
			v: 0,
			moved: false
		};
	}

	function move(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.id) return;
		const dx = e.clientX - drag.x;
		const dy = e.clientY - drag.y;
		if (!drag.moved) {
			if (Math.abs(dx) < 8) return;
			drag.moved = true;
			cardEl!.setPointerCapture(e.pointerId);
			stopPlaying();
		}
		drag.v = (e.clientX - drag.lastX) / Math.max(1, e.timeStamp - drag.lastT);
		drag.lastX = e.clientX;
		drag.lastT = e.timeStamp;
		gsap.set(cardEl!, { x: dx, y: dy * 0.2, rotation: dx * 0.05 });
		if (tracking) tint(dx / THROW);
	}

	function up(e: PointerEvent) {
		if (!drag || e.pointerId !== drag.id) return;
		const { moved, v, x } = drag;
		drag = null;
		if (!moved) {
			stopPlaying();
			return flip();
		}

		const dx = e.clientX - x;
		const direction = dx > 0 ? 1 : -1;
		if (Math.abs(dx) > THROW || Math.abs(v) > 0.8) {
			if (tracking) return mark(direction > 0 ? 'known' : 'learning', direction);
			// throwing a card away shows the next one; pulling right brings the last one back
			if (direction < 0 && !done) return toss(-1, () => (index += 1));
			if (direction > 0 && index > 0) return toss(1, () => (index -= 1));
		}
		settle();
	}

	function cancel() {
		if (!drag) return;
		drag = null;
		settle();
	}

	function keydown(e: KeyboardEvent) {
		if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
		const target = e.target instanceof Element ? e.target : null;
		if (target?.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
		// space and enter belong to whatever button has focus
		const onControl = !!target?.closest('button, a, label');

		switch (e.key) {
			case ' ':
			case 'ArrowUp':
			case 'ArrowDown':
				if (onControl && e.key === ' ') return;
				e.preventDefault();
				stopPlaying();
				flip();
				break;
			case 'ArrowLeft':
				e.preventDefault();
				stopPlaying();
				if (tracking) mark('learning');
				else prev();
				break;
			case 'ArrowRight':
				e.preventDefault();
				stopPlaying();
				if (tracking) mark('known');
				else next();
				break;
			case 'Backspace':
			case 'z':
				if (tracking) undo();
				break;
			case 's':
				if (!done) deck.toggleStar(card.term);
				break;
		}
	}

	onMount(() => {
		if (!entered && cardEl) {
			entered = true;
			gsap.from(cardEl, {
				y: -36,
				rotation: -3,
				opacity: 0,
				duration: 0.9,
				delay: 0.1,
				ease: 'power3.out'
			});
		}
		return stopPlaying;
	});

	$effect(() => {
		// the ring fills once the summary is on screen
		if (!ring) return;
		const circumference = 2 * Math.PI * 52;
		const share = round.length ? known / round.length : 0;
		gsap.fromTo(
			ring,
			{ strokeDashoffset: circumference },
			{ strokeDashoffset: circumference * (1 - share), duration: 1.1, ease: 'power3.out', delay: 0.15 }
		);
	});
</script>

<svelte:window onkeydown={keydown} />

<div class="flashcards">
	{#if tracking}
		<div class="tally">
			<span class="learning"><b class="num" bind:this={learningEl}>{learning}</b> Still learning</span>
			<span class="known">Know <b class="num" bind:this={knownEl}>{known}</b></span>
		</div>
	{/if}

	{#if !done}
		<div class="view" in:fly={{ y: 18, duration: 320 }}>
			<!-- space flips it from anywhere on the page, so the card itself needs no key handler -->
			<div
				class="card"
				bind:this={cardEl}
				role="button"
				tabindex="0"
				aria-label={flipped ? 'Show front' : 'Show back'}
				onpointerdown={down}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={cancel}
				onkeydown={(e) => e.key === 'Enter' && flip()}
			>
				<div class="flipper" bind:this={flipper}>
					<div class="face front" class:definition={deck.definitionUp} aria-hidden={flipped}>
						<p style:--fit={fit(plain(card.term))}>
							<Rich text={deck.definitionUp ? card.definition : card.term} />
						</p>
					</div>
					<div class="face back" class:definition={!deck.definitionUp} aria-hidden={!flipped}>
						<p style:--fit={fit(plain(card.term))}>
							<Rich text={deck.definitionUp ? card.term : card.definition} />
						</p>
					</div>
				</div>
				<span class="tint known" bind:this={tintKnown}><Check size={44} strokeWidth={2.5} /></span>
				<span class="tint learning" bind:this={tintLearning}><X size={44} strokeWidth={2.5} /></span>
				<button
					class="star"
					title="Star (S)"
					aria-label="Star"
					aria-pressed={deck.starred.has(card.term)}
					onclick={() => deck.toggleStar(card.term)}
				>
					<Star size={20} />
				</button>
			</div>
		</div>
	{:else}
		<div class="summary panel" in:fly={{ y: 18, duration: 320 }}>
			{#if tracking}
				<div class="result">
					<svg viewBox="0 0 120 120" aria-hidden="true">
						<circle class="track" cx="60" cy="60" r="52" />
						<circle
							class="fill"
							bind:this={ring}
							cx="60"
							cy="60"
							r="52"
							stroke-dasharray={2 * Math.PI * 52}
							stroke-dashoffset={2 * Math.PI * 52}
						/>
					</svg>
					<div class="stats">
						<p class="stat good"><b>{known}</b>Know</p>
						<p class="stat bad"><b>{learning}</b>Still learning</p>
					</div>
				</div>
				<div class="actions">
					{#if learning}
						<button class="primary" onclick={keepReviewing}>Keep reviewing</button>
					{/if}
					<button class={learning ? 'secondary' : 'primary'} onclick={() => restart()}>Restart</button>
				</div>
			{:else}
				<div>
					<p class="figure">{round.length}</p>
					<p class="caption">cards</p>
				</div>
				<div class="actions">
					<button class="primary" onclick={() => restart()}>Restart</button>
					<button class="secondary" onclick={() => (deck.mode = 'learn')}>Switch to Learn</button>
				</div>
			{/if}
		</div>
	{/if}

	<div class="progress" aria-hidden="true">
		<i style:width="{progress * 100}%"></i>
	</div>

	<div class="controls">
		<label class="switch">
			<input
				type="checkbox"
				role="switch"
				checked={tracking}
				onchange={(e) => {
					const on = e.currentTarget.checked;
					reset(() => (tracking = on));
				}}
			/>
			<span class="knob" aria-hidden="true"></span>
			Track progress
		</label>

		<div class="nav">
			{#if tracking}
				<button
					class="round learning"
					title="Still learning (←)"
					aria-label="Still learning"
					disabled={done}
					onclick={() => mark('learning')}><X size={22} /></button
				>
			{:else}
				<button class="round" title="Previous (←)" aria-label="Previous" onclick={prev}
					><ArrowLeft size={22} /></button
				>
			{/if}
			<span class="count num">{Math.min(index + 1, round.length)} / {round.length}</span>
			{#if tracking}
				<button
					class="round known"
					title="Know (→)"
					aria-label="Know"
					disabled={done}
					onclick={() => mark('known')}><Check size={22} /></button
				>
			{:else}
				<button class="round" title="Next (→)" aria-label="Next" disabled={done} onclick={next}
					><ArrowRight size={22} /></button
				>
			{/if}
		</div>

		<div class="tools">
			{#if tracking}
				<button
					class="icon"
					title="Undo (Z)"
					aria-label="Undo"
					disabled={!marks.length}
					onclick={undo}><Undo2 size={18} /></button
				>
			{:else}
				<button
					class="icon"
					title={playing ? 'Pause' : 'Autoplay'}
					aria-label="Autoplay"
					aria-pressed={playing}
					onclick={togglePlay}
				>
					{#if playing}<Pause size={18} />{:else}<Play size={18} />{/if}
				</button>
			{/if}
			<button
				class="icon"
				title="Shuffle"
				aria-label="Shuffle"
				aria-pressed={shuffled}
				onclick={toggleShuffle}><Shuffle size={18} /></button
			>
		</div>
	</div>
</div>

<style>
	.tally {
		display: flex;
		justify-content: space-between;
		margin-bottom: 14px;
		font-family: var(--display);
		font-weight: 600;
		font-size: 0.9375rem;
	}

	.tally span {
		display: inline-flex;
		align-items: center;
		gap: 10px;
	}

	.tally b {
		display: inline-grid;
		place-items: center;
		min-width: 36px;
		height: 26px;
		padding: 0 9px;
		border: 1.5px solid;
		border-radius: 13px;
	}

	.tally .learning b {
		color: var(--bad);
	}

	.tally .known b {
		color: var(--good);
	}

	.card,
	.summary {
		position: relative;
		height: clamp(330px, 54vh, 440px);
	}

	.card {
		perspective: 1600px;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		cursor: pointer;
		border-radius: 6px;
	}

	.flipper {
		position: absolute;
		inset: 0;
		transform-style: preserve-3d;
	}

	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 48px clamp(24px, 7%, 64px);
		overflow: hidden;
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-card);
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
	}

	.back {
		transform: rotateX(180deg);
	}

	.face p {
		font-family: var(--display);
		font-size: var(--fit);
		font-weight: 650;
		letter-spacing: -0.03em;
		line-height: 1.1;
		text-align: center;
		text-wrap: balance;
	}

	.face.definition p {
		max-width: 36ch;
		font-family: var(--text);
		font-size: clamp(1.25rem, 3vw, 1.625rem);
		font-weight: 400;
		letter-spacing: 0;
		line-height: 1.45;
	}

	.tint {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border-radius: 6px;
		opacity: 0;
		pointer-events: none;
	}

	.tint.known {
		background: color-mix(in srgb, var(--good-soft) 92%, transparent);
		color: var(--good);
	}

	.tint.learning {
		background: color-mix(in srgb, var(--bad-soft) 92%, transparent);
		color: var(--bad);
	}

	.star {
		position: absolute;
		top: 14px;
		right: 14px;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		border-radius: 50%;
		color: var(--graphite);
		transition:
			color 0.15s,
			transform 0.15s;
	}

	.star:hover {
		color: var(--ink);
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

	.result {
		display: flex;
		align-items: center;
		gap: 32px;
	}

	.result svg {
		width: 124px;
		height: 124px;
		transform: rotate(-90deg);
	}

	.result circle {
		fill: none;
		stroke-width: 10;
	}

	.result .track {
		stroke: var(--bad-soft);
	}

	.result .fill {
		stroke: var(--good);
		stroke-linecap: round;
	}

	.progress {
		height: 4px;
		margin-top: 24px;
		border-radius: 2px;
		background: color-mix(in srgb, var(--ink) 10%, transparent);
		overflow: hidden;
	}

	.progress i {
		display: block;
		height: 100%;
		background: var(--ink);
		transition: width 0.4s cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	.controls {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 12px;
		margin-top: 18px;
	}

	.nav {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.round {
		display: grid;
		place-items: center;
		width: 52px;
		height: 52px;
		border-radius: 50%;
		border: 1.5px solid var(--hairline);
		background: var(--paper);
		transition:
			border-color 0.15s,
			transform 0.15s;
	}

	.round:hover:not(:disabled) {
		border-color: var(--graphite);
	}

	.round:active:not(:disabled) {
		transform: scale(0.92);
	}

	.round.learning {
		color: var(--bad);
	}

	.round.known {
		color: var(--good);
	}

	.count {
		min-width: 88px;
		text-align: center;
		font-family: var(--display);
		font-size: 1.0625rem;
		font-weight: 600;
	}

	.tools {
		justify-self: end;
		display: flex;
		gap: 2px;
	}

	.switch {
		justify-self: start;
		font-size: 0.9375rem;
		color: var(--graphite);
	}

	@media (max-width: 640px) {
		.controls {
			grid-template-columns: 1fr auto;
			grid-template-areas:
				'nav nav'
				'switch tools';
			row-gap: 14px;
		}

		.nav {
			grid-area: nav;
			justify-self: center;
		}

		.switch {
			grid-area: switch;
		}

		.tools {
			grid-area: tools;
		}

		.result {
			flex-direction: column;
			gap: 20px;
		}
	}
</style>
