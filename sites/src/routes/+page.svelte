<script lang="ts">
	import { resolve } from '$app/paths';
	import { ThemeToggle, subjects } from '$lib';
</script>

<svelte:head>
	<title>Subjects</title>
</svelte:head>

<main>
	<header>
		<h1>Subjects</h1>
		<ThemeToggle />
	</header>
	<ul>
		{#each subjects as subject (subject.path)}
			<li>
				<a class="main" href={resolve(subject.path)}>
					<span class="subject">{subject.name}</span>
					<span class="description">{subject.description}</span>
				</a>
				<ul class="categories">
					{#each subject.sections as section (section.name)}
						{#if subject.sections.length > 1}
							<li class="section">{section.name}</li>
						{/if}
						{#each section.categories as c (c.path)}
							<li>
								<a href={resolve(c.path)}>
									<span class="category">{c.name}</span>
									<span class="count num">{c.count} {c.noun}</span>
								</a>
							</li>
						{/each}
					{/each}
				</ul>
			</li>
		{/each}
	</ul>
</main>

<style>
	main {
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

	h1 {
		font-family: var(--display);
		font-size: clamp(2.125rem, 8.5vw, 4.75rem);
		font-weight: 700;
		line-height: 0.95;
		letter-spacing: -0.04em;
	}

	ul {
		margin: 48px 0 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--hairline);
	}

	li {
		border-bottom: 1px solid var(--hairline);
	}

	a {
		color: inherit;
		text-decoration: none;
	}

	.main {
		display: grid;
		gap: 4px;
		padding: 22px 0 14px;
	}

	.subject {
		font-family: var(--display);
		font-size: 1.75rem;
		font-weight: 650;
		letter-spacing: -0.03em;
		line-height: 1.1;
	}

	.main:hover .subject,
	.categories a:hover .category {
		text-decoration: underline;
		text-decoration-thickness: 2px;
		text-underline-offset: 4px;
	}

	.description {
		color: var(--graphite);
	}

	/* each of a subject's decks, indented under it like a table of contents */
	.categories {
		margin: 0 0 14px;
		padding: 0 0 0 18px;
		list-style: none;
	}

	.categories li {
		border: 0;
	}

	.categories a {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 24px;
		padding: 6px 0;
	}

	/* a section's name heads its run of categories */
	.categories .section {
		padding: 14px 0 2px;
		color: var(--graphite);
		font-size: 0.8125rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.category {
		font-family: var(--display);
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.count {
		color: var(--graphite);
		font-size: 0.9375rem;
	}
</style>
