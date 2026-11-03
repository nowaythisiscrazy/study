<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { gsap } from 'gsap';
	import { load, save, type Deck, type Term } from './deck.svelte';
	import Rich from './Rich.svelte';
	import { choices, grade, shuffle, type Grade } from './answers';

	let { deck }: { deck: Deck } = $props();

	// new, then familiar once picked out of a lineup, then mastered once produced from memory
	type Level = 0 | 1 | 2;
	type Kind = 'choice' | 'written' | 'recall';
	type Question = { id: number; term: Term; kind: Kind; options: Term[]; tries: number };
	type Outcome = { correct: boolean; picked?: Term; typed?: string; grade?: Grade };

	const ROUND = 7;
	// a term missed this many times in a round waits for the next one
	const TRIES = 3;
	const ADVANCE_AFTER = 850;

	// each mode is remade when the deck's scope or direction changes, so it reads them once.
	// mastery belongs to the term, so every subset shares it; each direction is learned apart
	const { key, pool } = untrack(() => ({
		key: `${deck.key}:learn:${deck.reverse ? 'reverse' : 'forward'}`,
		pool: deck.pool
	}));
	const answerOf = (t: Term) => deck.answer(t);

	let levels = $state<Record<string, Level>>(load(key, {}));
	const level = (t: Term): Level => levels[t.term] ?? 0;

	const counts = $derived.by(() => {
		let mastered = 0;
		let familiar = 0;
		for (const t of pool) {
			if (level(t) === 2) mastered += 1;
			else if (level(t) === 1) familiar += 1;
		}
		return { mastered, familiar, fresh: pool.length - mastered - familiar };
	});

	let stage = $state<'question' | 'break' | 'finished'>('question');
	// raw so terms keep their identity; options are compared against the term they belong to
	let queue = $state.raw<Question[]>([]);
	const current = $derived(queue[0]);
	let outcome = $state.raw<Outcome | null>(null);
	let typed = $state('');
	let revealed = $state(false);
	let serial = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	let input = $state<HTMLInputElement>();
	let answers = $state<HTMLElement>();

	$effect(() => save(key, levels));

	function ask(term: Term, tries = 0): Question {
		const kind: Kind = level(term) === 0 ? 'choice' : deck.reverse ? 'recall' : 'written';
		return {
			id: serial++,
			term,
			kind,
			options: kind === 'choice' ? choices(term, pool, answerOf) : [],
			tries
		};
	}

	/** the next few unmastered terms, in syllabus order, asked in random order */
	function startRound() {
		const pending = pool.filter((t) => level(t) < 2);
		if (!pending.length) {
			stage = 'finished';
			return;
		}
		queue = shuffle(pending.slice(0, ROUND)).map((t) => ask(t));
		stage = 'question';
		clear();
	}

	async function clear() {
		outcome = null;
		typed = '';
		revealed = false;
		await tick();
		input?.focus();
	}

	function settle(correct: boolean, detail: Omit<Outcome, 'correct'> = {}) {
		if (!current || outcome) return;
		outcome = { correct, ...detail };
		if (correct) {
			levels[current.term.term] = Math.min(2, level(current.term) + 1) as Level;
			// a typo stays up until dismissed, so the right spelling gets seen
			if (detail.grade !== 'close') timer = setTimeout(advance, ADVANCE_AFTER);
		} else if (answers) {
			gsap.fromTo(answers, { x: 0 }, { keyframes: { x: [-9, 8, -5, 3, 0] }, duration: 0.4 });
		}
	}

	function advance() {
		clearTimeout(timer);
		if (!current || !outcome) return;
		const [asked, ...rest] = queue;
		if (!outcome.correct && asked.tries + 1 < TRIES) rest.push(ask(asked.term, asked.tries + 1));
		queue = rest;
		if (queue.length) {
			clear();
		} else {
			outcome = null;
			stage = counts.mastered === pool.length ? 'finished' : 'break';
		}
	}

	function choose(option: Term, el: HTMLElement) {
		if (!current || outcome) return;
		const correct = option === current.term;
		if (correct) gsap.fromTo(el, { scale: 1 }, { scale: 1.03, duration: 0.12, yoyo: true, repeat: 1 });
		settle(correct, { picked: option });
	}

	function submit() {
		if (!current || outcome) return;
		if (!typed.trim()) return settle(false, { typed: '' });
		const result = grade(typed, answerOf(current.term));
		settle(result !== 'wrong', { typed, grade: result });
	}

	/** the typed answer was right in a way the checker couldn't see */
	function override() {
		if (!current || !outcome || outcome.correct) return;
		levels[current.term.term] = Math.min(2, level(current.term) + 1) as Level;
		outcome = { ...outcome, correct: true };
		advance();
	}

	function recall(correct: boolean) {
		if (!revealed || outcome) return;
		settle(correct);
		// the definition is already on screen, so there's nothing more to show
		advance();
	}

	function again() {
		levels = {};
		startRound();
	}

	function keydown(e: KeyboardEvent) {
		if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
		const target = e.target instanceof Element ? e.target : null;
		if (target?.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
		// enter and space already press whatever button has focus
		const onControl = !!target?.closest('button, a');
		const confirm = e.key === 'Enter' || (e.key === ' ' && !onControl) || e.key === 'ArrowRight';

		if (stage === 'break') {
			if (confirm && !onControl) startRound();
			return;
		}
		if (stage !== 'question' || !current) return;

		if (outcome) {
			if (confirm && !onControl) {
				e.preventDefault();
				advance();
			}
		} else if (current.kind === 'choice') {
			const option = current.options[Number(e.key) - 1];
			const el = answers?.querySelectorAll<HTMLElement>('.option')[Number(e.key) - 1];
			if (option && el) choose(option, el);
		} else if (current.kind === 'recall') {
			if (!revealed && confirm && !onControl) {
				e.preventDefault();
				revealed = true;
			} else if (revealed && (e.key === '1' || e.key === '2')) {
				recall(e.key === '2');
			}
		}
	}

	onMount(() => {
		startRound();
		return () => clearTimeout(timer);
	});
</script>

<svelte:window onkeydown={keydown} />

<div class="learn">
	<div
		class="meter"
		title="{counts.mastered} mastered, {counts.familiar} familiar, {counts.fresh} new"
	>
		<div class="bar">
			<i class="mastered" style:width="{(counts.mastered / pool.length) * 100}%"></i>
			<i class="familiar" style:width="{(counts.familiar / pool.length) * 100}%"></i>
		</div>
		<span class="num">{counts.mastered} / {pool.length}</span>
	</div>

	{#if stage === 'question' && current}
		{#key current.id}
			<div class="question" in:fly={{ y: 14, duration: 300 }}>
				<div class="prompt" class:definition={!deck.reverse}>
					<p><Rich text={deck.prompt(current.term)} /></p>
				</div>

				<div class="answers" bind:this={answers}>
					{#if current.kind === 'choice'}
						<div class="options" class:long={deck.reverse}>
							{#each current.options as option, i (option.term)}
								<button
									class="option"
									class:right={outcome && option === current.term}
									class:wrong={outcome && !outcome.correct && outcome.picked === option}
									class:faded={outcome && option !== current.term && outcome.picked !== option}
									disabled={!!outcome}
									onclick={(e) => choose(option, e.currentTarget)}
								>
									<span class="key num">{i + 1}</span>
									<span class="text"><Rich text={answerOf(option)} /></span>
								</button>
							{/each}
						</div>
						{#if outcome && !outcome.correct}
							<div class="row">
								<button class="primary" onclick={advance}>Continue</button>
							</div>
						{/if}
					{:else if current.kind === 'written'}
						<form
							class="written"
							onsubmit={(e) => {
								e.preventDefault();
								if (outcome) advance();
								else submit();
							}}
						>
							<input
								bind:this={input}
								bind:value={typed}
								class="answer"
								class:right={outcome?.correct}
								class:wrong={outcome && !outcome.correct}
								readonly={!!outcome}
								placeholder="Type the term"
								aria-label="Your answer"
								autocomplete="off"
								autocapitalize="off"
								spellcheck="false"
							/>
							{#if outcome && outcome.grade !== 'right'}
								<div class="reveal" in:fly={{ y: -6, duration: 220 }}>
									{#if outcome.typed && !outcome.correct}<s>{outcome.typed}</s>{/if}
									<p class:good={outcome.correct}><Rich text={answerOf(current.term)} /></p>
								</div>
							{/if}
							<div class="row">
								{#if !outcome}
									<button type="button" class="skip" onclick={() => settle(false, { typed: '' })}
										>Don't know</button
									>
									<button class="primary" type="submit">Answer</button>
								{:else if !outcome.correct}
									<button type="button" class="secondary" onclick={override}>I was right</button>
									<button class="primary" type="submit">Continue</button>
								{:else if outcome.grade === 'close'}
									<button class="primary" type="submit">Continue</button>
								{/if}
							</div>
						</form>
					{:else if !revealed}
						<div class="row">
							<button class="primary" onclick={() => (revealed = true)}>Show {deck.noun.back}</button>
						</div>
					{:else}
						<div class="shown" in:fly={{ y: -10, duration: 260 }}>
							<p><Rich text={current.term.definition} /></p>
						</div>
						<div class="row">
							<button class="secondary missed" onclick={() => recall(false)}
								><span class="key num">1</span> Missed it</button
							>
							<button class="primary" onclick={() => recall(true)}
								><span class="key num">2</span> Got it</button
							>
						</div>
					{/if}
				</div>
			</div>
		{/key}
	{:else if stage === 'break'}
		<div class="panel" in:fly={{ y: 14, duration: 300 }}>
			<div class="stats">
				<p class="stat good"><b>{counts.mastered}</b>Mastered</p>
				<p class="stat fair"><b>{counts.familiar}</b>Familiar</p>
				<p class="stat"><b>{counts.fresh}</b>New</p>
			</div>
			<button class="primary" onclick={startRound}>Continue</button>
		</div>
	{:else if stage === 'finished'}
		<div class="panel" in:fly={{ y: 14, duration: 300 }}>
			<div>
				<p class="figure">{pool.length}</p>
				<p class="caption">mastered</p>
			</div>
			<div class="actions">
				<button class="primary" onclick={() => (deck.mode = 'test')}>Take a test</button>
				<button class="secondary" onclick={again}>Study again</button>
			</div>
		</div>
	{/if}
</div>

<style>
	.meter {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-bottom: 22px;
	}

	.bar {
		flex: 1;
		display: flex;
		height: 4px;
		border-radius: 2px;
		overflow: hidden;
		background: color-mix(in srgb, var(--ink) 10%, transparent);
	}

	.bar i {
		display: block;
		height: 100%;
		transition: width 0.6s cubic-bezier(0.2, 0.7, 0.2, 1);
	}

	.bar .mastered {
		background: var(--good);
	}

	.bar .familiar {
		background: color-mix(in srgb, var(--good) 38%, transparent);
	}

	.meter span {
		min-width: 64px;
		text-align: right;
		font-family: var(--display);
		font-size: 0.9375rem;
		font-weight: 600;
		color: var(--graphite);
	}

	.prompt {
		display: grid;
		place-items: center;
		min-height: 210px;
		padding: 40px clamp(20px, 6%, 56px);
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-card);
	}

	.prompt p {
		font-family: var(--display);
		font-size: clamp(1.75rem, 4.6vw, 2.5rem);
		font-weight: 650;
		letter-spacing: -0.03em;
		line-height: 1.1;
		text-align: center;
		text-wrap: balance;
	}

	.prompt.definition p {
		max-width: 40ch;
		font-family: var(--text);
		font-size: clamp(1.1875rem, 2.8vw, 1.4375rem);
		font-weight: 400;
		letter-spacing: 0;
		line-height: 1.45;
	}

	.answers {
		margin-top: 20px;
	}

	.options {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}

	.options.long {
		grid-template-columns: 1fr;
	}

	.option {
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 64px;
		padding: 14px 18px;
		border: 1.5px solid transparent;
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-low);
		text-align: left;
		transition:
			border-color 0.15s,
			background-color 0.15s,
			opacity 0.25s;
	}

	.option:hover:not(:disabled) {
		border-color: var(--graphite);
	}

	.option:disabled {
		opacity: 1;
	}

	.option.right {
		border-color: var(--good);
		background: var(--good-soft);
	}

	.option.wrong {
		border-color: var(--bad);
		background: var(--bad-soft);
	}

	.option.faded {
		opacity: 0.4;
	}

	.key {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border: 1.5px solid var(--hairline);
		border-radius: 5px;
		font-size: 0.8125rem;
		color: var(--graphite);
	}

	.option .text {
		font-family: var(--display);
		font-size: 1.0625rem;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.options.long .text {
		font-family: var(--text);
		font-weight: 400;
		font-size: 1rem;
		letter-spacing: 0;
	}

	.written {
		display: grid;
		gap: 14px;
	}

	.answer {
		width: 100%;
		height: 58px;
		padding: 0 18px;
		border: 1.5px solid var(--hairline);
		border-radius: 6px;
		background: var(--paper);
		font-size: 1.1875rem;
		outline: none;
		transition:
			border-color 0.15s,
			background-color 0.15s;
	}

	.answer:focus {
		border-color: var(--ink);
	}

	.answer.right {
		border-color: var(--good);
		background: var(--good-soft);
	}

	.answer.wrong {
		border-color: var(--bad);
		background: var(--bad-soft);
	}

	.reveal {
		display: grid;
		gap: 2px;
		padding: 0 4px;
	}

	.reveal s {
		color: var(--bad);
		text-decoration-thickness: 1.5px;
	}

	.reveal p {
		font-family: var(--display);
		font-size: 1.5rem;
		font-weight: 650;
		letter-spacing: -0.02em;
	}

	.reveal p.good {
		color: var(--good);
	}

	.shown {
		padding: 24px clamp(20px, 6%, 56px);
		margin-bottom: 16px;
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-low);
		text-align: center;
	}

	.shown p {
		font-size: 1.1875rem;
		line-height: 1.45;
		text-wrap: balance;
	}

	.row {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 12px;
		margin-top: 16px;
	}

	.written .row {
		margin-top: 0;
	}

	.skip {
		margin-right: auto;
		font-size: 0.9375rem;
		color: var(--graphite);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.skip:hover {
		color: var(--ink);
	}

	.row .key {
		width: 22px;
		height: 22px;
		font-size: 0.75rem;
		border-color: currentColor;
		color: inherit;
		opacity: 0.6;
	}

	.missed {
		color: var(--bad);
	}

	@media (max-width: 640px) {
		.options {
			grid-template-columns: 1fr;
		}
	}
</style>
