# Dependency maintenance — 1 December 2026

Use the latest Node.js 26 LTS patch and Bun 1.4.5. The committed `bun.lock` records the resolved versions. Run `bun install --frozen-lockfile` to reproduce the installation.

## Resolved direct packages

| Package | Locked version |
| --- | --- |
| `@tanstack/intent` | 0.5.6 |
| `@tanstack/react-router` | 1.170.46 |
| `@tanstack/react-start` | 1.170.0 |
| `nitro` | 3.0.261103-rc |
| `@vercel/analytics` | 2.0.1 |
| `framer-motion` | 14.14.0 |
| `lottie-web` | 5.13.0 |
| `lucide-react` | 1.75.0 |
| `react` | 19.3.1 |
| `react-dom` | 19.3.1 |
| `react-intersection-observer` | 11.0.1 |
| `react-lottie-player` | 2.1.0 |
| `@eslint/js` | 10.0.1 |
| `@types/react` | 19.3.0 |
| `@types/react-dom` | 19.3.0 |
| `@vitejs/plugin-react` | 6.3.0 |
| `autoprefixer` | 10.6.2 |
| `eslint` | 10.15.0 |
| `eslint-plugin-react-hooks` | 7.1.1 |
| `eslint-plugin-react-refresh` | 0.5.8 |
| `globals` | 17.14.0 |
| `jsdom` | 31.0.1 |
| `playwright` | 1.65.1 |
| `postcss` | 8.5.33 |
| `tailwindcss` | 3.4.19 |
| `typescript` | 6.0.3 |
| `typescript-eslint` | 8.73.0 |
| `vite` | 8.3.8 |
| `vitest` | 5.1.1 |

## Runtime and verification

- TanStack Router provides file-based routing and page metadata. Nitro builds the production Node server and the Vercel output.
- Tailwind remains on v3. TypeScript stays within the 6.0 patch line. Lottie animations load on the client.
- The frozen Bun install, Node and Vercel builds, type check, source tests, DOM tests, and browser smoke tests passed locally during the migration. ESLint reported Fast Refresh warnings, and Vite reported the upstream Lottie direct-eval warning.

The [November dependency audit](https://github.com/nirzaf/bigtradingjp/blob/b3bf310/docs/DEPENDENCIES.md) records findings for the previous npm lockfile. The verification above covers the migration and build.

See the [README](../README.md) for the current commands.
