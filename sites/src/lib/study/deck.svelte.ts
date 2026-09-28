import { SvelteSet } from 'svelte/reactivity';

/** `added` is when the content the term came from was posted, as an ISO timestamp */
export type Term = { term: string; definition: string; added?: string };

export type Mode = 'cards' | 'learn' | 'test' | 'match' | 'gravity';

/** which terms to study, by when they were added to the course */
export type Range =
	| { kind: 'all' }
	// local calendar days, yyyy-mm-dd, both ends included
	| { kind: 'dates'; from: string; to: string }
	// deck order from the first term through this one
	| { kind: 'upto'; term: string };

export function load<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw === null ? fallback : (JSON.parse(raw) as T);
	} catch {
		return fallback;
	}
}

export function save(key: string, value: unknown): void {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// private windows and full quotas just lose progress
	}
}

/** the viewer's local calendar day for a timestamp, as yyyy-mm-dd */
export function day(stamp: string): string {
	const d = new Date(stamp);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** a yyyy-mm-dd day the way a person writes it: "Aug 19" */
export function spell(dayString: string): string {
	const [y, m, d] = dayString.split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** One subject's terms plus what the viewer has marked on them, shared by every study mode. */
export class Deck {
	readonly terms: Term[];
	/** prefix for everything this deck keeps in local storage */
	readonly key: string;

	starred = new SvelteSet<string>();
	/** prompt with the term and answer with the definition, instead of the other way round */
	reverse = $state(false);
	starredOnly = $state(false);
	range = $state<Range>({ kind: 'all' });
	mode = $state<Mode>('cards');

	constructor(subject: string, terms: Term[]) {
		this.terms = terms;
		this.key = `study:${subject}`;
	}

	/** every day something was added, earliest first */
	get days(): string[] {
		return [...new Set(this.terms.flatMap((t) => (t.added ? [day(t.added)] : [])))].sort();
	}

	/** the terms every mode studies */
	get pool(): Term[] {
		const range = this.range;
		let terms = this.terms;
		if (range.kind === 'dates') {
			// a term nobody dated can't be placed in time, so no date range leaves it out
			terms = terms.filter(
				(t) => !t.added || (day(t.added) >= range.from && day(t.added) <= range.to)
			);
		} else if (range.kind === 'upto') {
			const end = terms.findIndex((t) => t.term === range.term);
			if (end >= 0) terms = terms.slice(0, end + 1);
		}
		// with nothing starred the filter has nothing to narrow to
		if (this.starredOnly && this.starred.size > 0) {
			terms = terms.filter((t) => this.starred.has(t.term));
		}
		return terms;
	}

	/** names the current selection, keeping saved progress on one subset apart from another */
	get scope(): string {
		const range = this.range;
		const span =
			range.kind === 'all'
				? 'all'
				: range.kind === 'dates'
					? `${range.from}..${range.to}`
					: `upto:${range.term}`;
		return this.starredOnly && this.starred.size > 0 ? `${span}+starred` : span;
	}

	/** whether the modes are studying less than the whole deck */
	get narrowed(): boolean {
		return this.pool.length < this.terms.length;
	}

	/** what a question shows */
	prompt(t: Term): string {
		return this.reverse ? t.term : t.definition;
	}

	/** what a question expects back */
	answer(t: Term): string {
		return this.reverse ? t.definition : t.term;
	}

	toggleStar(term: string): void {
		if (!this.starred.delete(term)) this.starred.add(term);
	}

	widen(): void {
		this.range = { kind: 'all' };
		this.starredOnly = false;
	}

	restore(): void {
		const saved = load<{
			starred?: string[];
			reverse?: boolean;
			starredOnly?: boolean;
			range?: Range;
			mode?: Mode;
		}>(this.key, {});
		for (const term of saved.starred ?? []) this.starred.add(term);
		this.reverse = saved.reverse ?? false;
		this.starredOnly = saved.starredOnly ?? false;
		this.mode = saved.mode ?? 'cards';
		const range = saved.range;
		// a regenerated deck may have dropped the term a saved range ended on
		if (range?.kind === 'upto' && !this.terms.some((t) => t.term === range.term)) return;
		if (range) this.range = range;
	}

	persist(): void {
		save(this.key, {
			starred: [...this.starred],
			reverse: this.reverse,
			starredOnly: this.starredOnly,
			range: this.range,
			mode: this.mode
		});
	}
}
