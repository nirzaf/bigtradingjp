# BIG TRADING - HEAVY MACHINERY TRADING REIMAGINED

A modern, responsive web application for BIG TRADING, showcasing heavy machinery and vehicle exports from Japan with multilingual support, SEO optimisations and smooth animations.

## 🌟 Revolutionary Features

- **Multilingual Support**: Full English and Japanese language support throughout the application
- **Responsive Design**: Mobile-first approach ensuring optimal experience across all devices
- **Interactive UI**: Smooth animations and transitions powered by Framer Motion
- **Advanced Machinery Showcase**: Dynamic galleries with 3D visualization showcasing the inventory with comprehensive filtering options
- **Innovative Business Solutions**: Clear presentation of how BIG TRADING is reimagining the industry
- **Real-time Updates**: Social media integration and live inventory status
- **Global Reach Optimization**: Advanced SEO and structured data for worldwide visibility
- **Next-gen Performance**: Cutting-edge optimization techniques for instantaneous loading times

## 🚜 Reimagining Heavy Machinery Trading

BIG TRADING is transforming the industry by:

- Revolutionizing the buying and selling experience for used heavy machinery and vehicles
- Offering comprehensive solutions for attachments and parts with advanced inventory systems
- Providing cutting-edge maintenance services with predictive technology
- Streamlining transportation and export to overseas markets with real-time tracking
- Pioneering sustainable solutions with solar power generation integration

The company handles all processes from procurement to delivery in-house through an innovative end-to-end platform, ensuring a seamless and transparent experience that reimagines how customers interact with heavy machinery trading.

## 🛠️ Technology Stack

- TanStack Start with server rendering and TanStack Router file-based routes
- React 19, TypeScript, Vite, and Tailwind CSS
- Framer Motion and Lottie animations
- Nitro for the Node.js production server and Vercel builds

## 🚀 Getting Started

Use Bun to install dependencies and the latest Node.js 26 LTS patch to run the tooling and production server. Vercel tracks the `26.x` release line.

```bash
bun install
bun run dev
```

The development server uses port 5173. To build and run the production server locally:

```bash
bun run build
PORT=4173 bun run start
```

Vercel uses the TanStack Start framework preset and Nitro to build the server and static assets.

For verification, run `bun run typecheck`, `bun run lint`, `bun run test`, and `bun run test:dom`. With the dev server running and Chromium installed via `bunx playwright install chromium`, run `bun run test:browser`. Set `SMOKE_BASE_URL=http://localhost:4173` to check the local production server.

## 🌐 Project Structure

```
/
├── public/            # Static assets
├── src/
│   ├── assets/        # Dynamic assets (images, animations)
│   ├── components/    # Reusable UI components
│   ├── contexts/      # React contexts (language, theme)
│   ├── data/          # Static data files
│   ├── pages/         # Page components
│   ├── routes/        # TanStack Start route definitions and metadata
│   ├── router.tsx     # Router factory
│   ├── routeTree.gen.ts # Generated route tree
│   ├── client.tsx     # Hydration and legacy hash links
│   ├── styles/        # Global styles
│   ├── types/         # TypeScript type definitions
│   └── utils/         # Utility functions
├── package.json       # Dependencies and scripts
└── vite.config.ts     # Vite configuration
```

## 🌍 Internationalization

The application supports both English and Japanese languages. The shared language provider manages the current language. Server rendering reads the saved language cookie, and the client synchronizes the preference with browser storage. The home and vehicle-detail routes use that preference for localized metadata.

## 🎨 Design System

The application uses a consistent color scheme that reflects our innovative approach to heavy machinery trading:

- Byzantine Blue (#3E5AC1): A rich, medium-deep blue with a slightly muted tone. Used for trust and professionalism.
- Ivory (#F7F7EA): A soft off-white shade with a warm undertone. Elegant and subtle backgrounds.
- White (#FEFEFE): Pure, bright white. Clean and neutral elements.
- Pumpkin (#F76C09): A vivid orange with strong energy. Eye-catching and bold accents.
- Violet Blue (#1844C6): A deep, electric blue with a hint of purple. Strong and confident elements.
- Safety Orange (#E77D2E): A strong, warm orange tone, associated with visibility and attention.

## 📱 Mobile-First Approach

The application is built with a mobile-first mindset, ensuring optimal user experience across all devices:


The application is built with a mobile-first mindset, ensuring optimal user experience across all devices:

- Responsive layouts using Flexbox and CSS Grid
- Fluid typography with rem units
- Optimized assets for various screen sizes
- Touch-friendly interactive elements

## Platform database and media

Use a Neon Free project and an isolated branch for previews. Copy `.env.example` to `.env.local` and fill in the pooled `DATABASE_URL`, direct `DATABASE_URL_DIRECT`, application origin in `BETTER_AUTH_URL`, a strong `BETTER_AUTH_SECRET`, and the private ImageKit key. Local and deployed secrets belong in ignored environment files or the hosting provider's secret store.

```sh
bun --env-file=.env.local run db:migrate
bun --env-file=.env.local run db:import
bun --env-file=.env.local run db:import-images
bun --env-file=.env.local run dev
```

The catalog import preserves existing product IDs and existing edits. The image import uses repository content hashes and records each original path as an alias. Existing bookmarked image paths continue to resolve from `public/`. Confirm ImageKit storage and delivery usage before adding large media collections.

The public catalog uses published records in Neon. Staff sign in at `/admin/login`. Bootstrap the first administrator once by setting `ADMIN_NAME` and `ADMIN_EMAIL` for the target environment and piping a strong password from a protected prompt or password store into `bun --env-file=.env.local run db:admin`. The command refuses to run when an active administrator already exists. Further staff accounts are managed in the portal. Enquiries are saved in the database for staff follow-up.

See the [platform runbook](docs/platform-runbook.md) for verification, deployment, and recovery.
