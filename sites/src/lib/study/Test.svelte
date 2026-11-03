<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { gsap } from 'gsap';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import type { Deck, Term } from './deck.svelte';
	import Rich from './Rich.svelte';
	import { choices, distractors, grade, shuffle } from './answers';

	let { deck }: { deck: Deck } = $props();

	type Kind = 'truefalse' | 'choice' | 'written';
	/** `shown` is what a true-or-false question pairs the term with: its own answer or another's */
	type Question = { term: Term; kind: Kind; options: Term[]; shown: Term };
	type Response = { verdict?: boolean; pick?: number; typed?: string };

	const KINDS: { id: Kind; label: string }[] = [
		{ id: 'truefalse', label: 'True or false' },
		{ id: 'choice', label: 'Multiple choice' },
		{ id: 'written', label: 'Written' }
	];

	// each mode is remade when the deck's scope or direction changes, so it reads them once
	const { pool, writable } = untrack(() => ({
		pool: deck.pool,
		// typing out a whole definition isn't a fair question
		writable: !deck.reverse
	}));
	const answerOf = (t: Term) => deck.answer(t);

	let phase = $state<'setup' | 'taking' | 'results'>('setup');
	let count = $state(Math.min(20, pool.length));
	let kinds = $state<Record<Kind, boolean>>({ truefalse: true, choice: true, written: writable });
	// raw so terms keep their identity for grading
	let questions = $state.raw<Question[]>([]);
	let responses = $state<Response[]>([]);
	let started = 0;
	let took = $state(0);
	let percent = $state(0);

	let root = $state<HTMLElement>();
	let sheets = $state<HTMLElement[]>([]);
	let submitBar = $state<HTMLElement>();

	const enabled = $derived(KINDS.filter((k) => kinds[k.id]));
	const sections = $derived(
		KINDS.map((k) => ({
			...k,
			items: questions.map((q, i) => ({ q, i })).filter(({ q }) => q.kind === k.id)
		})).filter((s) => s.items.length)
	);
	const results = $derived(questions.map((q, i) => correct(q, responses[i])));
	const right = $derived(results.filter(Boolean).length);
	const unanswered = $derived(questions.filter((q, i) => !answered(q, responses[i])).length);

	function question(term: Term, kind: Kind): Question {
		if (kind === 'truefalse') {
			const [other] = Math.random() < 0.5 ? [] : distractors(term, pool, 1, answerOf);
			return { term, kind, options: [], shown: other ?? term };
		}
		return {
			term,
			kind,
			options: kind === 'choice' ? choices(term, pool, answerOf) : [],
			shown: term
		};
	}

	function answered(q: Question, r: Response | undefined): boolean {
		if (!r) return false;
		if (q.kind === 'truefalse') return r.verdict !== undefined;
		if (q.kind === 'choice') return r.pick !== undefined;
		return !!r.typed?.trim();
	}

	function correct(q: Question, r: Response | undefined): boolean {
		if (!r) return false;
		if (q.kind === 'truefalse') return r.verdict === (q.shown === q.term);
		if (q.kind === 'choice') return r.pick !== undefined && q.options[r.pick] === q.term;
		return grade(r.typed ?? '', answerOf(q.term)) !== 'wrong';
	}

	async function start() {
		const picked = shuffle(pool).slice(0, count);
		const ids = enabled.map((k) => k.id);
		const built: Question[] = [];
		let from = 0;
		ids.forEach((kind, i) => {
			// the earlier sections take the remainder
			const size = Math.floor(picked.length / ids.length) + (i < picked.length % ids.length ? 1 : 0);
			for (const term of picked.slice(from, from + size)) built.push(question(term, kind));
			from += size;
		});
		questions = built;
		responses = built.map(() => ({}));
		percent = 0;
		started = performance.now();
		phase = 'taking';
		await tick();
		root?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	function respond(i: number, response: Response) {
		if (phase !== 'taking') return;
		Object.assign(responses[i], response);
		if (questions[i].kind !== 'written') onward(i);
	}

	/** brings the next question up once this one is answered */
	function onward(i: number) {
		const next = sheets[i + 1] ?? submitBar;
		setTimeout(() => {
			next?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			next?.querySelector('input')?.focus({ preventScroll: true });
		}, 220);
	}

	async function finish() {
		took = performance.now() - started;
		phase = 'results';
		await tick();
		root?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		const target = Math.round((right / questions.length) * 100);
		const shown = { value: 0 };
		gsap.to(shown, {
			value: target,
			duration: 1.1,
			delay: 0.2,
			ease: 'power2.out',
			onUpdate: () => (percent = Math.round(shown.value))
		});
	}

	function clock(ms: number): string {
		const total = Math.round(ms / 1000);
		return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
	}
</script>

<div class="test" bind:this={root}>
	{#if phase === 'setup'}
		<div class="setup" in:fly={{ y: 14, duration: 300 }}>
			<div class="field">
				<label class="label" for="test-count">Questions</label>
				<div class="count">
					<input
						id="test-count"
						type="range"
						min="1"
						max={pool.length}
						bind:value={count}
						style:--fill="{((count - 1) / Math.max(1, pool.length - 1)) * 100}%"
					/>
					<span class="num">{count}</span>
				</div>
			</div>

			<div class="field">
				<span class="label" id="test-kinds">Question types</span>
				<div class="kinds" role="group" aria-labelledby="test-kinds">
					{#each KINDS as k (k.id)}
						<button
							class="chip"
							aria-pressed={kinds[k.id]}
							disabled={k.id === 'written' && !writable}
							title={k.id === 'written' && !writable ? 'Answer with terms to use written questions' : undefined}
							onclick={() => (kinds[k.id] = !kinds[k.id])}
						>
							{#if kinds[k.id]}<Check size={14} strokeWidth={3} />{/if}
							{k.label}
						</button>
					{/each}
				</div>
			</div>

			<button class="primary" disabled={!enabled.length} onclick={start}>Start test</button>
		</div>
	{:else}
		{#if phase === 'results'}
			<div class="score panel" in:fly={{ y: 14, duration: 300 }}>
				<p class="figure">{percent}<small>%</small></p>
				<div class="stats">
					<p class="stat"><b>{right}/{questions.length}</b>Correct</p>
					<p class="stat"><b>{clock(took)}</b>Time</p>
				</div>
				<div class="actions">
					<button class="primary" onclick={start}>New test</button>
					<button class="secondary" onclick={() => (phase = 'setup')}>Change settings</button>
				</div>
			</div>
		{/if}

		{#each sections as section (section.id)}
			<h3>{section.label}</h3>
			{#each section.items as { q, i } (i)}
				{@const r = responses[i]}
				{@const graded = phase === 'results'}
				<article
					class="sheet"
					class:right={graded && results[i]}
					class:wrong={graded && !results[i]}
					bind:this={sheets[i]}
				>
					<header>
						<span class="num">{i + 1} / {questions.length}</span>
						{#if graded}
							<span class="mark">
								{#if results[i]}<Check size={18} strokeWidth={2.5} />{:else}<X
										size={18}
										strokeWidth={2.5}
									/>{/if}
							</span>
						{/if}
					</header>

					{#if q.kind === 'truefalse'}
						<div class="pair">
							<p class="side term"><Rich text={deck.reverse ? q.term.term : q.shown.term} /></p>
							<p class="side definition">
								<Rich text={deck.reverse ? q.shown.definition : q.term.definition} />
							</p>
						</div>
						<div class="options two">
							{#each [true, false] as verdict (verdict)}
								<button
									class="choice"
									aria-pressed={r.verdict === verdict}
									class:right={graded && verdict === (q.shown === q.term)}
									class:wrong={graded && r.verdict === verdict && verdict !== (q.shown === q.term)}
									disabled={graded}
									onclick={() => respond(i, { verdict })}>{verdict ? 'True' : 'False'}</button
								>
							{/each}
						</div>
						{#if graded && !results[i] && q.shown !== q.term}
							<p class="fix"><Rich text={answerOf(q.term)} /></p>
						{/if}
					{:else if q.kind === 'choice'}
						<p class="prompt" class:long={!deck.reverse}><Rich text={deck.prompt(q.term)} /></p>
						<div class="options" class:long={deck.reverse}>
							{#each q.options as option, n (option.term)}
								<button
									class="choice"
									aria-pressed={r.pick === n}
									class:right={graded && option === q.term}
									class:wrong={graded && r.pick === n && option !== q.term}
									disabled={graded}
									onclick={() => respond(i, { pick: n })}><Rich text={answerOf(option)} /></button
								>
							{/each}
						</div>
					{:else}
						<p class="prompt long"><Rich text={deck.prompt(q.term)} /></p>
						<input
							class="answer"
							bind:value={r.typed}
							readonly={graded}
							placeholder="Type the term"
							aria-label="Answer to question {i + 1}"
							autocomplete="off"
							autocapitalize="off"
							spellcheck="false"
							onkeydown={(e) => e.key === 'Enter' && onward(i)}
						/>
						{#if graded && !results[i]}
							<p class="fix"><Rich text={answerOf(q.term)} /></p>
						{/if}
					{/if}
				</article>
			{/each}
		{/each}

		{#if phase === 'taking'}
			<div class="submit" bind:this={submitBar}>
				{#if unanswered}
					<span class="num">{unanswered} unanswered</span>
				{/if}
				<button class="primary" onclick={finish}>Submit test</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.test {
		scroll-margin-top: 24px;
	}

	.setup {
		display: grid;
		gap: 32px;
		justify-items: start;
		padding: clamp(24px, 5vw, 40px);
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-card);
	}

	.field {
		display: grid;
		gap: 12px;
		width: 100%;
	}

	.count {
		display: flex;
		align-items: center;
		gap: 20px;
	}

	.count span {
		min-width: 3ch;
		font-family: var(--display);
		font-size: 2rem;
		font-weight: 700;
		letter-spacing: -0.03em;
		text-align: right;
	}

	input[type='range'] {
		flex: 1;
		height: 6px;
		border-radius: 3px;
		appearance: none;
		background: linear-gradient(var(--ink), var(--ink)) 0 0 / var(--fill) 100% no-repeat,
			color-mix(in srgb, var(--ink) 12%, transparent);
		cursor: pointer;
	}

	input[type='range']::-webkit-slider-thumb {
		appearance: none;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: var(--paper);
		border: 2px solid var(--ink);
		box-shadow: var(--shadow-low);
	}

	input[type='range']::-moz-range-thumb {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: var(--paper);
		border: 2px solid var(--ink);
	}

	.kinds {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.score {
		min-height: 0;
		margin-bottom: 40px;
	}

	h3 {
		margin: 40px 0 14px;
		font-family: var(--display);
		font-size: 1.25rem;
		font-weight: 700;
		letter-spacing: -0.02em;
	}

	h3:first-of-type {
		margin-top: 0;
	}

	.sheet {
		position: relative;
		margin-bottom: 16px;
		padding: 20px clamp(18px, 4vw, 32px) 26px;
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow-low);
		scroll-margin: 96px;
	}

	.sheet.right {
		box-shadow:
			inset 4px 0 var(--good),
			var(--shadow-low);
	}

	.sheet.wrong {
		box-shadow:
			inset 4px 0 var(--bad),
			var(--shadow-low);
	}

	.sheet header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		min-height: 24px;
		margin-bottom: 12px;
		font-size: 0.875rem;
		color: var(--graphite);
	}

	.sheet.right .mark {
		color: var(--good);
	}

	.sheet.wrong .mark {
		color: var(--bad);
	}

	.prompt {
		margin-bottom: 18px;
		font-family: var(--display);
		font-size: 1.5rem;
		font-weight: 650;
		letter-spacing: -0.02em;
		line-height: 1.2;
	}

	.prompt.long {
		font-family: var(--text);
		font-size: 1.1875rem;
		font-weight: 400;
		letter-spacing: 0;
		line-height: 1.5;
	}

	.pair {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
		gap: 28px;
		margin-bottom: 20px;
	}

	.side.term {
		font-family: var(--display);
		font-size: 1.375rem;
		font-weight: 650;
		letter-spacing: -0.02em;
		line-height: 1.2;
	}

	.side.definition {
		padding-left: 28px;
		border-left: 1px solid var(--hairline);
		font-size: 1.0625rem;
	}

	.options {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}

	.options.long {
		grid-template-columns: 1fr;
	}

	.choice {
		min-height: 52px;
		padding: 12px 16px;
		border: 1.5px solid var(--hairline);
		border-radius: 6px;
		text-align: left;
		font-family: var(--display);
		font-size: 1.0625rem;
		font-weight: 600;
		transition:
			border-color 0.15s,
			background-color 0.15s;
	}

	.options.long .choice {
		font-family: var(--text);
		font-weight: 400;
		font-size: 1rem;
	}

	.options.two .choice {
		text-align: center;
	}

	.choice:hover:not(:disabled) {
		border-color: var(--graphite);
	}

	.choice:disabled {
		opacity: 1;
		cursor: default;
	}

	.choice[aria-pressed='true'] {
		border-color: var(--ink);
		background: color-mix(in srgb, var(--ink) 6%, transparent);
	}

	.choice.right {
		border-color: var(--good);
		background: var(--good-soft);
	}

	.choice.wrong {
		border-color: var(--bad);
		background: var(--bad-soft);
	}

	.answer {
		width: 100%;
		height: 54px;
		padding: 0 16px;
		border: 1.5px solid var(--hairline);
		border-radius: 6px;
		background: var(--paper);
		font-size: 1.125rem;
		outline: none;
	}

	.answer:focus {
		border-color: var(--ink);
	}

	.sheet.right .answer {
		border-color: var(--good);
		background: var(--good-soft);
	}

	.sheet.wrong .answer {
		border-color: var(--bad);
		background: var(--bad-soft);
	}

	.sheet.wrong .answer:not(:placeholder-shown) {
		text-decoration: line-through;
	}

	.fix {
		margin-top: 12px;
		font-family: var(--display);
		font-size: 1.25rem;
		font-weight: 650;
		letter-spacing: -0.01em;
		color: var(--good);
	}

	.submit {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 16px;
		margin-top: 28px;
		color: var(--graphite);
		scroll-margin: 96px;
	}

	@media (max-width: 640px) {
		.pair {
			grid-template-columns: 1fr;
			gap: 12px;
		}

		.side.definition {
			padding: 12px 0 0;
			border-left: 0;
			border-top: 1px solid var(--hairline);
		}

		.options {
			grid-template-columns: 1fr;
		}

		.options.two {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
