import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
	// Mirror the Nuxt `~` / `@` root aliases so server services (which import
	// models and utils through `~/...`) can be exercised directly by tests.
	resolve: {
		alias: {
			'~': rootDir,
			'@': rootDir,
		},
	},
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node',
	},
});
