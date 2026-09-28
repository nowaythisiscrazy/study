<script lang="ts">
	import { onMount } from 'svelte';
	import Moon from '@lucide/svelte/icons/moon';
	import Sun from '@lucide/svelte/icons/sun';
	import { syncTheme, theme, toggleTheme } from './theme.svelte';

	const next = $derived(theme.current === 'dark' ? 'light' : 'dark');

	/** the new icon turns in as it arrives */
	function turn(_: Element) {
		return {
			duration: 320,
			css: (t: number) => `transform: rotate(${(1 - t) * -80}deg) scale(${0.6 + 0.4 * t}); opacity: ${t}`
		};
	}

	onMount(syncTheme);
</script>

<button
	class="icon"
	title="Switch to {next} mode"
	aria-label="Switch to {next} mode"
	onclick={toggleTheme}
>
	{#key theme.current}
		<span class="glyph" in:turn>
			{#if theme.current === 'dark'}<Sun size={18} />{:else}<Moon size={18} />{/if}
		</span>
	{/key}
</button>

<style>
	button {
		position: relative;
	}

	/* stacked, so the incoming icon doesn't shove the outgoing one aside */
	.glyph {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
	}
</style>
