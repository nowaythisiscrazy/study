# sites

Flashcard sets as a static SvelteKit site, one route per subject, built for GitHub Pages.

## Adding a subject

A subject is a folder under `src/routes` holding a `deck.json` and a page that hands it to `Study`:

```
src/routes/anth/
  +page.svelte
  deck.json
```

```svelte
<script lang="ts">
	import { Study } from '$lib';
	import deck from './deck.json';
</script>

<Study {...deck} />
```

```json
{
	"subject": "Anthropology",
	"description": "Intro to Anthropology, Fall 2026",
	"terms": [{ "term": "culture", "definition": "…", "added": "2026-08-19T17:11:23.000Z" }]
}
```

- Terms run in syllabus order: "Up to a term" studies from the top of the list through the one picked.
- `added` is optional: when the content a term came from was posted. The scraper records it for
  every module and topic in `downloads/<course>/manifest.json`. A date range never drops an undated
  term.
- The index page lists every subject once, with each of its categories under it.

## Adding a category

A subject's own `deck.json` is its "Terms" unless it names a `category`. Any other category is a
folder inside the subject with the same page and a `deck.json` that names it:

```
src/routes/anth/lectures/
  +page.svelte
  deck.json
```

```json
{
	"subject": "Anthropology",
	"category": "Guest Lectures",
	"description": "What each guest lecturer argued, drilled as multiple choice",
	"style": "questions",
	"terms": [{ "term": "According to Holmes, …?", "definition": "…", "added": "…" }]
}
```

- The study page shows a switch between a subject's categories, and each one keeps its own stars
  and progress.
- `"style": "questions"` makes each term a question and its definition the answer: cards always
  prompt with the question, nothing asks for a typed answer, and Gravity is left out.
- Question decks underline the subject's terms wherever their text uses them, with the definition
  on hover or tap. A subject whose own deck names a category has no terms, so nothing is underlined.

## Likely and All

A term marked `"likely": true` belongs to the subject's Likely section as well as All. The index and
the study page then show both sections, Likely first. Likely decks read the same `deck.json` as All
and keep only the marked terms, so the two never drift apart.

Each category's Likely page lives in the subject's `likely` folder, mirroring the categories, and
passes `likely` to `Study`:

```
src/routes/anth/likely/
  +page.svelte            imports ../deck.json
  concepts/+page.svelte   imports ../../concepts/deck.json
```

```svelte
<Study {...deck} likely />
```

- A category with no likely terms is left out of the Likely section.
- Each section keeps its own stars and progress.

## Developing

```sh
npm install
npm run dev
npm run check
```

## Deploying

`.github/workflows/pages.yml` builds and publishes on pushes to `main` that touch `sites/`. In the
repository's Pages settings, set the source to GitHub Actions. The build sets `BASE_PATH` to
`/<repo>` so links work under the project URL.
