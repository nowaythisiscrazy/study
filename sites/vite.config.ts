import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// every route is prerendered, so the build is a plain folder of html for github pages
			adapter: adapter(),
			paths: {
				// github pages serves a project site under /<repo>; the deploy workflow sets this
				base: (process.argv.includes('dev') ? '' : (process.env.BASE_PATH ?? '')) as
					| ''
					| `/${string}`
			}
		})
	]
});
