<!--
	The definition of whichever underlined term is hovered or tapped, hung just below it, or above
	when there's no room. It lives outside the cards so a flip or a clipped face can't hide it.
-->
<script lang="ts">
	import { fly } from 'svelte/transition';
	import { plain, type Tip } from './rich.svelte';

	let { tip }: { tip: Tip } = $props();

	const GAP = 8;
	const EDGE = 12;

	let box = $state<HTMLElement>();
	let left = $state(0);
	let top = $state(0);
	let above = $state(false);

	function place() {
		const anchor = tip.anchor;
		if (!anchor || !box) return;
		if (!anchor.isConnected) return tip.hide();
		const r = anchor.getBoundingClientRect();
		const { offsetWidth: w, offsetHeight: h } = box;
		left = Math.min(Math.max(EDGE, r.left + r.width / 2 - w / 2), innerWidth - w - EDGE);
		above = r.bottom + GAP + h > innerHeight - EDGE && r.top - GAP - h > EDGE;
		top = above ? r.top - GAP - h : r.bottom + GAP;
	}

	$effect(() => {
		tip.term;
		tip.anchor;
		place();
	});
</script>

<svelte:window onscroll={place} onresize={place} />

{#if tip.term}
	<div
		class="tip"
		role="tooltip"
		bind:this={box}
		style:left="{left}px"
		style:top="{top}px"
		transition:fly={{ y: above ? 4 : -4, duration: 140 }}
	>
		<p class="term">{plain(tip.term.term)}</p>
		<p class="definition">{tip.term.definition}</p>
	</div>
{/if}

<style>
	.tip {
		position: fixed;
		z-index: 50;
		width: max-content;
		max-width: min(340px, calc(100vw - 24px));
		padding: 12px 14px;
		border: 1px solid var(--hairline);
		border-radius: 8px;
		background: var(--paper);
		box-shadow: var(--shadow-card);
		color: var(--ink);
		text-align: left;
		pointer-events: none;
	}

	.term {
		font-family: var(--display);
		font-size: 1rem;
		font-weight: 650;
		letter-spacing: -0.01em;
	}

	.definition {
		margin-top: 4px;
		font-family: var(--text);
		font-size: 0.9375rem;
		font-weight: 400;
		letter-spacing: 0;
		line-height: 1.5;
	}
</style>
