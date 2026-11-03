<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { gsap } from 'gsap';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { day, spell, type Deck, type Range, type Term } from './deck.svelte';
	import { plain } from './rich.svelte';

	let { deck }: { deck: Deck } = $props();

	// a page keeps one deck, so its noun never changes
	const RANGES: { id: Range['kind']; label: string }[] = untrack(() => [
		{ id: 'all', label: 'All' },
		{ id: 'dates', label: 'By date' },
		{ id: 'upto', label: `Up to a ${deck.noun.one}` }
	]);

	let open = $state(false);
	let panel = $state<HTMLElement>();
	let trigger = $state<HTMLButtonElement>();

	const days = $derived(deck.days);
	/** the deck in order, split into runs posted on the same day, for the term picker */
	const runs = $derived.by(() => {
		const out: { label: string; terms: Term[] }[] = [];
		let last = '';
		for (const t of deck.terms) {
			const on = t.added ? day(t.added) : '';
			if (!out.length || on !== last) out.push({ label: on ? spell(on) : 'Undated', terms: [] });
			out[out.length - 1].terms.push(t);
			last = on;
		}
		return out;
	});

	function pick(kind: Range['kind']) {
		if (kind === deck.range.kind) return;
		// a new range starts out covering everything, so nothing drops away until it's narrowed
		if (kind === 'dates') deck.range = { kind, from: days[0], to: days[days.length - 1] };
		else if (kind === 'upto') deck.range = { kind, term: deck.terms[deck.terms.length - 1].term };
		else deck.range = { kind };
	}

	function setDates(from: string, to: string) {
		// an emptied date field means that end is wide open again
		from ||= days[0];
		to ||= days[days.length - 1];
		deck.range = from <= to ? { kind: 'dates', from, to } : { kind: 'dates', from: to, to: from };
	}

	async function show() {
		open = true;
		await tick();
		gsap.from(panel!, {
			opacity: 0,
			y: -8,
			scale: 0.97,
			transformOrigin: 'top right',
			duration: 0.22,
			ease: 'power2.out'
		});
		panel!.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
	}

	function hide(refocus = true) {
		open = false;
		if (refocus) trigger?.focus();
	}

	function outside(e: PointerEvent) {
		const target = e.target as Node;
		if (open && !panel?.contains(target) && !trigger?.contains(target)) hide(false);
	}
</script>

<svelte:window
	onpointerdown={outside}
	onkeydown={(e) => {
		if (open && e.key === 'Escape') hide();
	}}
/>

<div class="settings">
	<button
		class="icon"
		bind:this={trigger}
		title="Study settings"
		aria-label="Study settings"
		aria-expanded={open}
		aria-controls="study-settings"
		onclick={() => (open ? hide() : show())}
	>
		<SlidersHorizontal size={18} />
		{#if deck.narrowed}<span class="dot" title="Studying part of the deck"></span>{/if}
	</button>

	{#if open}
		<div class="popover" id="study-settings" role="dialog" aria-label="Study settings" bind:this={panel}>
			<section>
				<h3 class="label" id="range-label">Study</h3>
				<div class="segments" role="radiogroup" aria-labelledby="range-label">
					{#each RANGES as r (r.id)}
						<button
							role="radio"
							aria-checked={deck.range.kind === r.id}
							disabled={r.id === 'dates' && !days.length}
							onclick={() => pick(r.id)}>{r.label}</button
						>
					{/each}
				</div>

				{#if deck.range.kind === 'dates'}
					{@const range = deck.range}
					<div class="dates">
						<label>
							<span>From</span>
							<input
								type="date"
								min={days[0]}
								max={days[days.length - 1]}
								value={range.from}
								onchange={(e) => setDates(e.currentTarget.value, range.to)}
							/>
						</label>
						<label>
							<span>To</span>
							<input
								type="date"
								min={days[0]}
								max={days[days.length - 1]}
								value={range.to}
								onchange={(e) => setDates(range.from, e.currentTarget.value)}
							/>
						</label>
					</div>
				{:else if deck.range.kind === 'upto'}
					<label class="picker">
						<span class="visually-hidden">Last {deck.noun.one} to study</span>
						<select
							value={deck.range.term}
							onchange={(e) => (deck.range = { kind: 'upto', term: e.currentTarget.value })}
						>
							{#each runs as run, i (i)}
								<optgroup label={run.label}>
									{#each run.terms as t (t.term)}
										<option value={t.term}>{plain(t.term)}</option>
									{/each}
								</optgroup>
							{/each}
						</select>
						<ChevronDown size={16} />
					</label>
				{/if}

				<p class="count">
					<span class="num">{deck.pool.length}</span> of <span class="num">{deck.terms.length}</span> {deck.noun.many}
				</p>
			</section>

			<section class="line">
				<label class="switch">
					<span class="label">Starred only</span>
					<input
						type="checkbox"
						role="switch"
						checked={deck.starredOnly}
						disabled={!deck.starred.size}
						onchange={(e) => (deck.starredOnly = e.currentTarget.checked)}
					/>
					<span class="knob" aria-hidden="true"></span>
				</label>
			</section>

			<!-- a question deck only ever answers with the answer -->
			{#if !deck.questions}
				<section>
					<h3 class="label" id="answer-label">Answer with</h3>
					<div class="segments" role="radiogroup" aria-labelledby="answer-label">
						<button role="radio" aria-checked={!deck.reverse} onclick={() => (deck.reverse = false)}
							>Term</button
						>
						<button role="radio" aria-checked={deck.reverse} onclick={() => (deck.reverse = true)}
							>Definition</button
						>
					</div>
				</section>
			{/if}
		</div>
	{/if}
</div>

<style>
	.icon {
		position: relative;
	}

	.dot {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--highlight);
		box-shadow: 0 0 0 2px var(--desk);
	}

	/* anchored to whatever positioned box holds the trigger, so a page can line it up with its edge */
	.popover {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 20;
		display: grid;
		gap: 22px;
		width: min(360px, calc(100vw - 32px));
		padding: 20px;
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-card);
	}

	section {
		display: grid;
		gap: 12px;
	}

	.dates {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}

	.dates label {
		display: grid;
		gap: 4px;
		font-size: 0.8125rem;
		color: var(--graphite);
	}

	input[type='date'],
	select {
		width: 100%;
		height: 40px;
		padding: 0 10px;
		border: 1.5px solid var(--hairline);
		border-radius: 6px;
		background: var(--paper);
		font-size: 0.9375rem;
		color: var(--ink);
		outline: none;
	}

	input[type='date']:focus,
	select:focus {
		border-color: var(--ink);
	}

	.picker {
		position: relative;
		display: block;
	}

	select {
		appearance: none;
		padding-right: 34px;
		cursor: pointer;
	}

	.picker :global(svg) {
		position: absolute;
		right: 12px;
		top: 12px;
		color: var(--graphite);
		pointer-events: none;
	}

	.count {
		font-size: 0.875rem;
		color: var(--graphite);
	}

	.count .num:first-child {
		color: var(--ink);
		font-weight: 700;
	}

	.switch {
		display: flex;
		justify-content: space-between;
	}
</style>
