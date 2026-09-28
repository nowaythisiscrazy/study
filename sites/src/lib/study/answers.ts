import type { Term } from './deck.svelte';

export function shuffle<T>(items: readonly T[]): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/**
 * `count` other terms to offer beside `target` as wrong choices.
 *
 * Decks run in syllabus order, so drawing from the terms around the target keeps the wrong
 * choices on the same topic, which makes them worth thinking about.
 */
export function distractors(
	target: Term,
	pool: readonly Term[],
	count: number,
	field: (t: Term) => string
): Term[] {
	const at = pool.indexOf(target);
	const nearest = pool
		.map((t, i) => ({ t, gap: Math.abs(i - at) + Math.random() * 6 }))
		.sort((a, b) => a.gap - b.gap)
		.map(({ t }) => t);

	const seen = new Set([field(target)]);
	const out: Term[] = [];
	for (const t of shuffle(nearest.slice(0, count * 4 + 1))) {
		if (out.length === count) break;
		if (seen.has(field(t))) continue;
		seen.add(field(t));
		out.push(t);
	}
	return out;
}

/** `target` and its distractors, in random order */
export function choices(target: Term, pool: readonly Term[], field: (t: Term) => string): Term[] {
	return shuffle([target, ...distractors(target, pool, 3, field)]);
}

const LETTERS: Record<string, string> = { ł: 'l', ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', đ: 'd', þ: 'th' };

/** strips everything a typed answer shouldn't be marked down for */
export function normalize(text: string): string {
	return text
		.toLowerCase()
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[łøæœßđþ]/g, (c) => LETTERS[c])
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.replace(/^(the|a|an) /, '');
}

function distance(a: string, b: string): number {
	let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			row[j] = Math.min(
				prev[j] + 1,
				row[j - 1] + 1,
				prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
			);
		}
		prev = row;
	}
	return prev[b.length];
}

/** the forms an answer can be typed in: with or without a parenthetical, either side of a slash */
function forms(answer: string): string[] {
	const out = new Set([normalize(answer), normalize(answer.replace(/\([^)]*\)/g, ''))]);
	for (const part of answer.split(/\/|;| or /)) out.add(normalize(part));
	out.delete('');
	return [...out];
}

export type Grade = 'right' | 'close' | 'wrong';

/** `close` is a typo's distance from the answer, which still counts */
export function grade(input: string, answer: string): Grade {
	const guess = normalize(input);
	if (!guess) return 'wrong';

	const accepted = forms(answer);
	if (accepted.includes(guess)) return 'right';
	for (const form of accepted) {
		const slack = form.length < 5 ? 0 : form.length < 10 ? 1 : 2;
		if (distance(guess, form) <= slack) return 'close';
	}
	return 'wrong';
}

/** seconds with one decimal, the way a stopwatch reads */
export function seconds(ms: number): string {
	return (Math.max(0, ms) / 1000).toFixed(1);
}
