<!--
	A whole study set: flashcards, learn, test, and two games over one list of terms.
	Every deck route renders one of these with its own deck.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { gsap } from 'gsap';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ThemeToggle from '../ThemeToggle.svelte';
	import { subjects, type Category } from '../subjects';
	import { Deck, type Mode, type Term } from './deck.svelte';
	import { Glossary, Tip, provideGloss } from './rich.svelte';
	import GlossTip from './GlossTip.svelte';
	import Settings from './Settings.svelte';
	import Flashcards from './Flashcards.svelte';
	import Learn from './Learn.svelte';
	import Test from './Test.svelte';
	import Match from './Match.svelte';
	import Gravity from './Gravity.svelte';
	import TermList from './TermList.svelte';

	let {
		subject,
		description,
		category,
		style,
		terms,
		likely = false
	}: {
		subject: string;
		description: string;
		/** left out on a subject's main deck, its terms */
		category?: string;
		/** "questions" when each term is a question and its definition the answer */
		style?: string;
		terms: Term[];
		/** the page is in its subject's Likely section, so it studies only the terms flagged likely */
		likely?: boolean;
	} = $props();

	// a route hands over one deck for the life of the page; the main deck keeps the
	// storage it had before subjects grew categories
	const deck = untrack(() => {
		const name = category ? `${subject}:${category}` : subject;
		// each section keeps its own stars and progress, because a saved position or range
		// would point at different terms in the other section
		return likely
			? new Deck(`${name}:Likely`, terms.filter((t) => t.likely), style === 'questions')
			: new Deck(name, terms, style === 'questions');
	});

	const modes: { id: Mode; label: string }[] = [
		{ id: 'cards', label: 'Flashcards' },
		{ id: 'learn', label: 'Learn' },
		{ id: 'test', label: 'Test' },
		{ id: 'match', label: 'Match' },
		// typing a whole answer before it lands isn't a game anyone can win
		...(deck.questions ? [] : [{ id: 'gravity' as const, label: 'Gravity' }])
	];

	// a page is one route for its whole life, so its subject and section never change
	const here = (c: Category) => c.path === page.route.id;
	const home = untrack(() =>
		subjects.find((s) => s.sections.some((section) => section.categories.some(here)))
	);
	const section = untrack(() => home?.sections.find((s) => s.categories.some(here)));
	/** the other decks in this deck's section, to switch between */
	const categories = section?.categories ?? [];
	/** this category in each of the subject's sections, to switch between */
	const sections = untrack(() => {
		const name = categories.find(here)?.name;
		return (home?.sections ?? []).map((s) => ({
			name: s.name,
			// a category with no likely terms has no Likely deck, so that section opens on its first
			path: (s.categories.find((c) => c.name === name) ?? s.categories[0]).path
		}));
	});

	// questions lean on the subject's terms, so each one they use can be looked up in place
	const tip = new Tip();
	const glossed = deck.questions && !!home?.glossary.length;
	if (glossed) provideGloss({ glossary: new Glossary(home!.glossary), tip });

	// modes shuffle and read saved progress, neither of which can happen while prerendering
	let ready = $state(false);
	/** a term picked from the list, for the flashcards to jump to */
	let focus = $state<string | null>(null);

	let nav: HTMLElement;
	let pencil: SVGSVGElement;
	let lead: SVGPathElement;
	let retrace: SVGPathElement;
	let drawn = false;

	// flashcards only care which side faces up, so they survive a direction switch
	const stage = $derived(
		deck.mode === 'cards'
			? `cards:${deck.scope}`
			: `${deck.mode}:${deck.scope}:${deck.reverse}`
	);

	/**
	 * A hand-drawn line `width` wide: it wanders, bows a little, and never runs quite straight.
	 * The second pass comes back right to left, the way a pencil underline gets gone over.
	 */
	function scribble(width: number, pass: 0 | 1): string {
		const from = pass ? width - 6 : 4;
		const to = pass ? width * (0.12 + Math.random() * 0.18) : width - 4;
		const base = pass ? 9.2 : 7;
		// a stroke starts and lifts off at a slant
		const tilt = (Math.random() - 0.5) * 2.4;
		const steps = Math.max(3, Math.round(width / 26));
		const points = Array.from({ length: steps + 1 }, (_, i) => {
			const t = i / steps;
			const wobble = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 2.2;
			return [from + (to - from) * t, base + tilt * (t - 0.5) + wobble - Math.sin(t * Math.PI) * 1.2];
		});
		const at = ([x, y]: number[]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
		let d = `M${at(points[0])}`;
		for (let i = 1; i < points.length - 1; i++) {
			const [x, y] = points[i];
			const [nx, ny] = points[i + 1];
			d += ` Q${at([x, y])} ${at([(x + nx) / 2, (y + ny) / 2])}`;
		}
		return `${d} L${at(points[points.length - 1])}`;
	}

	/** pencils a fresh line under the active mode */
	function underline(animate: boolean) {
		const tab = nav.querySelector<HTMLElement>(`[data-mode="${deck.mode}"]`);
		if (!tab) return;
		const draw = () => {
			const width = tab.offsetWidth + 12;
			pencil.setAttribute('width', String(width));
			pencil.setAttribute('viewBox', `0 0 ${width} 16`);
			lead.setAttribute('d', scribble(width, 0));
			retrace.setAttribute('d', scribble(width, 1));
			gsap.set(pencil, { x: tab.offsetLeft - 6, opacity: 1 });
			for (const stroke of [lead, retrace]) {
				const length = stroke.getTotalLength();
				gsap.set(stroke, {
					strokeDasharray: length,
					strokeDashoffset: animate ? length : 0
				});
			}
			if (animate) {
				gsap
					.timeline()
					.to(lead, { strokeDashoffset: 0, duration: 0.34, ease: 'power2.inOut' })
					.to(retrace, { strokeDashoffset: 0, duration: 0.26, ease: 'power1.out' }, '-=0.06');
			}
		};
		if (animate) gsap.to(pencil, { opacity: 0, duration: 0.1, onComplete: draw });
		else draw();
	}

	function pick(term: string) {
		focus = term;
		deck.mode = 'cards';
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	onMount(() => {
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
			// every tween still runs its callbacks, just without anything to watch
			gsap.globalTimeline.timeScale(1000);
		}
		deck.restore();
		ready = true;

		// the tab widths aren't final until the display face arrives
		document.fonts.ready.then(() => underline(false));
		const resize = () => underline(false);
		addEventListener('resize', resize);
		return () => removeEventListener('resize', resize);
	});

	$effect(() => {
		if (ready) deck.persist();
	});

	$effect(() => {
		deck.mode;
		if (!ready) return;
		underline(drawn);
		drawn = true;
	});
</script>

<svelte:head>
	<title>{subject}</title>
	<meta name="description" content={description} />
</svelte:head>

<main class="study">
	<header>
		<div class="title">
			<h1>{subject}</h1>
			<p>{description}</p>
			{#if sections.length > 1}
				<nav class="switch segments" aria-label="Section">
					{#each sections as s (s.name)}
						<a href={resolve(s.path)} aria-current={s.name === section?.name ? 'page' : undefined}
							>{s.name}</a
						>
					{/each}
				</nav>
			{/if}
			{#if categories.length > 1}
				<nav class="switch segments" aria-label="Category">
					{#each categories as c (c.path)}
						<a href={resolve(c.path)} aria-current={c.path === page.route.id ? 'page' : undefined}
							>{c.name}</a
						>
					{/each}
				</nav>
			{/if}
		</div>

		<div class="options">
			<Settings {deck} />
			<ThemeToggle />
		</div>
	</header>

	<nav class="modes" bind:this={nav}>
		<svg class="pencil" bind:this={pencil} height="16" aria-hidden="true">
			<defs>
				<!-- graphite on paper: a ragged edge, and coverage that thins where the tooth of the paper shows -->
				<filter id="graphite" x="-4%" y="-60%" width="108%" height="220%">
					<feTurbulence type="fractalNoise" baseFrequency="0.08 0.7" numOctaves="2" seed="3" result="warp" />
					<feDisplacementMap
						in="SourceGraphic"
						in2="warp"
						scale="2.6"
						xChannelSelector="R"
						yChannelSelector="G"
						result="rough"
					/>
					<feTurbulence type="fractalNoise" baseFrequency="0.7 1.6" numOctaves="1" seed="11" result="tooth" />
					<feComponentTransfer in="tooth" result="coverage">
						<feFuncA type="table" tableValues="0.2 1 1" />
					</feComponentTransfer>
					<feComposite in="rough" in2="coverage" operator="in" />
				</filter>
			</defs>
			<g filter="url(#graphite)">
				<path class="lead" bind:this={lead} />
				<path class="retrace" bind:this={retrace} />
			</g>
		</svg>
		{#each modes as m (m.id)}
			<button
				data-mode={m.id}
				class:active={deck.mode === m.id}
				aria-current={deck.mode === m.id ? 'page' : undefined}
				onclick={() => (deck.mode = m.id)}>{m.label}</button
			>
		{/each}
	</nav>

	<section class="stage">
		{#if ready}
			{#if deck.pool.length}
				{#key stage}
					<div class="mode" in:fly={{ y: 10, duration: 280 }}>
						{#if deck.mode === 'cards'}
							<Flashcards {deck} bind:focus />
						{:else if deck.mode === 'learn'}
							<Learn {deck} />
						{:else if deck.mode === 'test'}
							<Test {deck} />
						{:else if deck.mode === 'match'}
							<Match {deck} />
						{:else}
							<Gravity {deck} />
						{/if}
					</div>
				{/key}
			{:else}
				<div class="empty panel" in:fly={{ y: 10, duration: 280 }}>
					<p>No {deck.noun.many} match these settings.</p>
					<button class="secondary" onclick={() => deck.widen()}>Study all {deck.noun.many}</button>
				</div>
			{/if}
		{/if}
	</section>

	<TermList {deck} {ready} onpick={pick} />
	{#if glossed}
		<GlossTip {tip} />
	{/if}
</main>

<style>
	.study {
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

	.title {
		min-width: 0;
	}

	h1 {
		font-family: var(--display);
		font-size: clamp(2.125rem, 8.5vw, 4.75rem);
		font-weight: 700;
		line-height: 0.95;
		letter-spacing: -0.04em;
		hyphens: auto;
	}

	.title p {
		margin-top: 12px;
		color: var(--graphite);
		font-size: 1.0625rem;
	}

	/* links, so each section and category is its own page, dressed as the segmented control */
	.switch {
		width: fit-content;
		margin-top: 20px;
	}

	.switch + .switch {
		margin-top: 8px;
	}

	.switch a {
		padding: 6px 14px;
		border-radius: 4px;
		font-size: 0.9375rem;
		color: var(--graphite);
		text-decoration: none;
		white-space: nowrap;
		transition:
			background-color 0.15s,
			color 0.15s,
			box-shadow 0.15s;
	}

	.switch a:hover {
		color: var(--ink);
	}

	.switch a[aria-current='page'] {
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow-low);
	}

	/* the settings popover hangs from here, flush with the page edge */
	.options {
		position: relative;
		display: flex;
		gap: 2px;
		flex: none;
		margin-top: 4px;
	}

	.modes {
		position: relative;
		display: flex;
		gap: 26px;
		margin: 40px -6px 0;
		padding: 4px 6px 10px;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.modes button {
		flex: none;
		padding: 4px 0;
		font-family: var(--display);
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		color: var(--graphite);
		transition: color 0.2s;
	}

	.modes button:hover,
	.modes button.active {
		color: var(--ink);
	}

	.pencil {
		position: absolute;
		left: 0;
		bottom: 0;
		opacity: 0;
		overflow: visible;
		pointer-events: none;
	}

	.pencil path {
		fill: none;
		stroke: var(--pencil);
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.pencil .lead {
		stroke-width: 3;
		opacity: 0.85;
	}

	.pencil .retrace {
		stroke-width: 2;
		opacity: 0.6;
	}

	.stage {
		margin-top: 24px;
		min-height: 540px;
	}

	.empty {
		color: var(--graphite);
		font-size: 1.125rem;
	}

	@media (max-width: 640px) {
		.options {
			margin-top: 0;
		}

		.modes {
			justify-content: space-between;
			gap: 12px;
			margin-top: 28px;
		}

		.modes button {
			font-size: 1rem;
		}
	}
</style>
