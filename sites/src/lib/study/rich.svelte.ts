import { getContext, setContext } from 'svelte';
import type { Term } from './deck.svelte';

/**
 * A run of card text: plain, a name the deck marked as `**Name**`, or a phrase that is a term
 * in the subject's glossary.
 */
export type Piece = { text: string; name?: boolean; term?: Term };

const NAME = /\*\*(.+?)\*\*/g;
// a phrase can't start or end inside a word, whatever the alphabet
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}])';
const EDGE_AFTER = '(?![\\p{L}\\p{N}])';
// shorter than this, a term turns up inside too much ordinary prose to be worth marking
const SHORTEST = 4;
// terms that are also everyday words, which questions mostly use in the everyday sense
const EVERYDAY = new Set([
	'analogy', 'belief', 'descent', 'displacement', 'exchange', 'fiber', 'gossip', 'hypothesis',
	'incorporation', 'interview', 'listener', 'livelihood', 'magic', 'power', 'productivity',
	'refusal', 'role', 'separation', 'status', 'theory'
]);

/** card text with its name markers taken out, for places that can only show plain text */
export function plain(text: string): string {
	return text.replace(NAME, '$1');
}

/** splits text into names and the plain runs between them */
export function names(text: string): Piece[] {
	const out: Piece[] = [];
	let at = 0;
	for (const m of text.matchAll(NAME)) {
		if (m.index > at) out.push({ text: text.slice(at, m.index) });
		out.push({ text: m[1], name: true });
		at = m.index + m[0].length;
	}
	if (at < text.length) out.push({ text: text.slice(at) });
	return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Finds a deck's terms wherever they turn up in other cards' text. */
export class Glossary {
	#lowercase: RegExp | null;
	#proper: RegExp | null;
	#byPhrase = new Map<string, Term>();
	#cache = new Map<string, Piece[]>();

	constructor(terms: Term[]) {
		// a qualifier like '(culture)' only tells same-named terms apart, so the phrase is what's
		// before it, and a bare term outranks a qualified one with the same phrase
		const ranked = [...terms].sort((a, b) => Number(a.term.includes('(')) - Number(b.term.includes('(')));
		for (const t of ranked) {
			const phrase = plain(t.term).replace(/\s*\(.*\)\s*$/, '').trim();
			if (phrase.length < SHORTEST || EVERYDAY.has(phrase)) continue;
			// one ordinary word that needed a qualifier, like 'shared (culture)', means too little alone
			if (t.term.includes('(') && !/[\s\p{Lu}]/u.test(phrase)) continue;
			// lowercase terms match any case, since they open sentences too; names match exactly
			const key = phrase === phrase.toLowerCase() ? phrase : `=${phrase}`;
			if (!this.#byPhrase.has(key)) this.#byPhrase.set(key, t);
		}
		const keys = [...this.#byPhrase.keys()].sort((a, b) => b.length - a.length);
		const lower = keys.filter((k) => !k.startsWith('='));
		const proper = keys.filter((k) => k.startsWith('=')).map((k) => k.slice(1));
		// longest first, so 'cultural relativism' wins over anything inside it; plurals count
		this.#lowercase = lower.length
			? new RegExp(`${EDGE_BEFORE}(${lower.map(escape).join('|')})(?:e?s)?${EDGE_AFTER}`, 'giu')
			: null;
		this.#proper = proper.length
			? new RegExp(`${EDGE_BEFORE}(${proper.map(escape).join('|')})${EDGE_AFTER}`, 'gu')
			: null;
	}

	/** `text` as names, glossary terms, and plain runs; each term is marked where it first appears */
	pieces(text: string): Piece[] {
		const hit = this.#cache.get(text);
		if (hit) return hit;

		const seen = new Set<Term>();
		const out: Piece[] = [];
		for (const piece of names(text)) {
			if (piece.name) out.push(piece);
			else out.push(...this.#find(piece.text, seen));
		}
		this.#cache.set(text, out);
		return out;
	}

	#find(text: string, seen: Set<Term>): Piece[] {
		const found: { start: number; end: number; term: Term }[] = [];
		for (const [pattern, proper] of [
			[this.#lowercase, false],
			[this.#proper, true]
		] as const) {
			if (!pattern) continue;
			for (const m of text.matchAll(pattern)) {
				const term = this.#byPhrase.get(proper ? `=${m[1]}` : m[1].toLowerCase());
				if (term) found.push({ start: m.index, end: m.index + m[0].length, term });
			}
		}
		found.sort((a, b) => a.start - b.start || b.end - a.end);

		const out: Piece[] = [];
		let at = 0;
		for (const f of found) {
			// the two patterns can overlap, and a term only gets marked once per card
			if (f.start < at || seen.has(f.term)) continue;
			seen.add(f.term);
			if (f.start > at) out.push({ text: text.slice(at, f.start) });
			out.push({ text: text.slice(f.start, f.end), term: f.term });
			at = f.end;
		}
		if (at < text.length) out.push({ text: text.slice(at) });
		return out;
	}
}

/** The definition popover: which term it shows, and the word it hangs from. */
export class Tip {
	term = $state.raw<Term | null>(null);
	anchor = $state.raw<HTMLElement | null>(null);
	/** opened by a tap or a click, so it stays until something else is tapped */
	pinned = $state(false);

	show(term: Term, anchor: HTMLElement, pinned = false): void {
		this.term = term;
		this.anchor = anchor;
		this.pinned = pinned;
	}

	hide(): void {
		this.term = null;
		this.anchor = null;
		this.pinned = false;
	}
}

type Gloss = { glossary: Glossary; tip: Tip };
const KEY = Symbol('gloss');

/** lets every card's text below look terms up and open the popover */
export function provideGloss(gloss: Gloss): void {
	setContext(KEY, gloss);
}

export function useGloss(): Gloss | undefined {
	return getContext<Gloss | undefined>(KEY);
}
