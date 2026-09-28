export type Theme = 'dark' | 'light';

/** mirrors <html data-theme>, which app.html sets before the page paints */
export const theme = $state<{ current: Theme }>({ current: 'dark' });

export function syncTheme(): void {
	theme.current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function toggleTheme(): void {
	const root = document.documentElement;
	theme.current = theme.current === 'dark' ? 'light' : 'dark';
	root.classList.add('theming');
	root.dataset.theme = theme.current;
	try {
		localStorage.setItem('theme', theme.current);
	} catch {
		// the choice just won't outlive the page
	}
	setTimeout(() => root.classList.remove('theming'), 400);
}
