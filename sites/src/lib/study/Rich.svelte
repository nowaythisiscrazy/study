<!--
	Card text with its names marked like a highlighter went over them, and, in a deck that has a
	glossary, its terms underlined: hovering one or tapping it shows the term's definition.
-->
<script lang="ts">
	import type { Term } from './deck.svelte';
	import { names, useGloss } from './rich.svelte';

	/** `gloss` off keeps text quiet where a tap already means something, like a game tile */
	let { text, gloss = true }: { text: string; gloss?: boolean } = $props();

	const context = useGloss();
	const pieces = $derived(gloss && context ? context.glossary.pieces(text) : names(text));
	let spans = $state<HTMLElement[]>([]);

	// a definition hanging from text that's gone, or changed under it, would point at nothing
	$effect(() => {
		pieces;
		return () => {
			if (context?.tip.anchor && spans.includes(context.tip.anchor)) context.tip.hide();
		};
	});

	function enter(e: PointerEvent, term: Term) {
		if (e.pointerType === 'mouse' && !context!.tip.pinned) {
			context!.tip.show(term, e.currentTarget as HTMLElement);
		}
	}

	function leave(e: PointerEvent) {
		if (e.pointerType === 'mouse' && !context!.tip.pinned) context!.tip.hide();
	}

	/** terms sit inside cards and answers that react to taps of their own, so this one is kept */
	function toggle(e: Event, term: Term) {
		e.stopPropagation();
		e.preventDefault();
		const tip = context!.tip;
		const anchor = e.currentTarget as HTMLElement;
		if (tip.pinned && tip.anchor === anchor) tip.hide();
		else tip.show(term, anchor, true);
	}

	function key(e: KeyboardEvent, term: Term) {
		if (e.key === 'Enter' || e.key === ' ') toggle(e, term);
		else if (e.key === 'Escape') context!.tip.hide();
	}
</script>

{#each pieces as piece, i (i)}{#if piece.name}<b class="name">{piece.text}</b>{:else if piece.term}{@const term = piece.term}<span
			class="gloss"
			role="button"
			tabindex="0"
			aria-expanded={context?.tip.anchor === spans[i]}
			bind:this={spans[i]}
			onpointerenter={(e) => enter(e, term)}
			onpointerleave={leave}
			onpointerdown={(e) => e.stopPropagation()}
			onclick={(e) => toggle(e, term)}
			onkeydown={(e) => key(e, term)}
			onblur={() => context!.tip.hide()}>{piece.text}</span
		>{:else}{piece.text}{/if}{/each}

<style>
	/* a highlighter swiped through the lower half, so a name jumps out without shouting */
	.name {
		font-weight: 650;
		background: linear-gradient(
			transparent 58%,
			color-mix(in srgb, var(--highlight) 45%, transparent) 58% 94%,
			transparent 94%
		);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}

	.gloss {
		text-decoration-line: underline;
		text-decoration-style: dotted;
		text-decoration-thickness: 2px;
		text-decoration-color: color-mix(in srgb, currentColor 55%, transparent);
		text-underline-offset: 0.18em;
		cursor: help;
	}

	.gloss:hover,
	.gloss[aria-expanded='true'] {
		text-decoration-style: solid;
		text-decoration-color: var(--pen);
	}

	.gloss:focus-visible {
		border-radius: 2px;
	}
</style>
