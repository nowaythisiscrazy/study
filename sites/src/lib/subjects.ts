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
export type Subject = {
	path: Pathname;
	name: string;
	description: string;
	categories: Category[];
	/** the main deck's terms, which the subject's other decks explain wherever they use them */
	glossary: Term[];
};

// every folder with a deck.json is a route, so the list builds itself
const files = import.meta.glob<DeckFile>('/src/routes/**/deck.json', {
	eager: true,
	import: 'default'
});

/** every subject in path order, each with its categories, main deck first */
export const subjects: Subject[] = (() => {
	const by = new Map<string, Subject>();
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
				categories: [],
				glossary: []
			};
			by.set(root, subject);
		}
		if (!deck.category) subject.glossary = deck.terms;
		subject.categories.push({
			path,
			name: deck.category ?? 'Terms',
			count: deck.terms.length,
			noun: deck.style === 'questions' ? 'questions' : 'terms'
		});
	}
	return [...by.values()];
})();
