import type { Pathname } from '$app/types';
import type { Term } from './study/deck.svelte';

/**
 * What a route's `deck.json` holds. A subject's main deck leaves `category` out and is its
 * "Terms"; any other category sits in a folder beneath it with its own deck.json.
 */
export type DeckFile = {
	subject: string;
	description: string;
	category?: string;
	/** "questions" when each card's term is a question and its definition the answer */
	style?: string;
	terms: Term[];
};

export type Category = { path: Pathname; name: string; count: number; noun: string };
/** one view of a subject's decks: every term, or only the terms flagged likely */
export type Section = { name: string; categories: Category[] };
export type Subject = {
	path: Pathname;
	name: string;
	description: string;
	/** "All", preceded by "Likely" when any of the subject's terms is flagged likely */
	sections: Section[];
	/** the main deck's terms, which the subject's other decks explain wherever they use them */
	glossary: Term[];
};

/** A category's Likely deck lives in the subject's `likely` folder, which mirrors its categories. */
function likelyPath(root: string, path: string): Pathname {
	return `${root}/likely${path.slice(root.length)}` as Pathname;
}

// every folder with a deck.json is a route, so the list builds itself
const files = import.meta.glob<DeckFile>('/src/routes/**/deck.json', {
	eager: true,
	import: 'default'
});

/** every subject in path order, each with its sections, and each section with its categories, main deck first */
export const subjects: Subject[] = (() => {
	const by = new Map<string, Omit<Subject, 'sections'> & { likely: Section; all: Section }>();
	const decks = Object.entries(files)
		.map(([file, deck]) => ({
			path: file.slice('/src/routes'.length, -'/deck.json'.length) as Pathname,
			deck
		}))
		// a subject's own folder sorts ahead of the folders inside it
		.sort((a, b) => a.path.localeCompare(b.path));
	for (const { path, deck } of decks) {
		const root = `/${path.split('/')[1]}` as Pathname;
		let subject = by.get(root);
		if (!subject) {
			subject = {
				path: root,
				name: deck.subject,
				description: deck.description,
				glossary: [],
				likely: { name: 'Likely', categories: [] },
				all: { name: 'All', categories: [] }
			};
			by.set(root, subject);
		}
		if (!deck.category) subject.glossary = deck.terms;
		const name = deck.category ?? 'Terms';
		const noun = deck.style === 'questions' ? 'questions' : 'terms';
		subject.all.categories.push({ path, name, count: deck.terms.length, noun });
		const likely = deck.terms.filter((t) => t.likely).length;
		if (likely) {
			subject.likely.categories.push({ path: likelyPath(root, path), name, count: likely, noun });
		}
	}
	return [...by.values()].map(({ likely, all, ...subject }) => ({
		...subject,
		sections: likely.categories.length ? [likely, all] : [all]
	}));
})();
