# Yapak Natin — Adventure Map & Digital Memory Scrapbook

**Yapak Natin** is an offline-first progressive web app (PWA) for tracking travels across all **82 Philippine provinces** and preserving shared memories in an interactive digital scrapbook. Built with **React 19, TypeScript, Leaflet, IndexedDB, and Supabase**, it works locally out of the box and optionally syncs in real time across paired devices.

---

## Key Features

- **Interactive 82-Province Philippines Map:** Explore and pin visited provinces and cities using **Leaflet** (`PhilippinesMap.tsx`, `phProvincesTracker.ts`).
- **Digital Scrapbook & Page Canvas:** Create, edit, and style photo memories with stickers, custom book covers, camera capture, and keepsake cards (`ScrapbookEditor.tsx`, `ScrapbookPageCanvas.tsx`, `Keepsakes.tsx`).
- **Year Recap & Image Export:** Generate shareable recap cards via `html-to-image` (`YearRecapModal.tsx`).
- **Offline-First Storage & Backup/Restore:** Persists memories locally in the browser using **IndexedDB (`idb`)** with JSON backup and restore support (`storage.ts`).
- **Optional Cloud Sync & Shared Scrapbook:** Pair two devices via invite codes with **Supabase Auth & Postgres** (`cloudSync.ts`, `couple.ts`, `supabase/schema.sql`), supporting offline edit queueing and automatic reconciliation.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Mapping:** Leaflet (`leaflet`, `@types/leaflet`)
- **Storage & Sync:** IndexedDB (`idb`), Supabase (`@supabase/supabase-js`)
- **Testing & Linting:** Node built-in test runner (`node --test`), `fake-indexeddb`, `jsdom`, `oxlint`
- **Deployment:** Cloudflare Workers (`wrangler`) / Vercel

---

## Getting Started

```bash
# Install dependencies
npm install

# Run development server (works offline-first without Supabase)
npm run dev

# Type-check & build for production
npm run build

# Run tests & linter
npm test
npm run lint
```

### Optional: Enable Shared Cloud Sync (Supabase)

1. Run [`supabase/schema.sql`](supabase/schema.sql) in your Supabase project.
2. Copy `.env.example` to `.env.local` and fill in your Supabase project URL and publishable/anon key.
3. See [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) for full auth callback and Cloudflare Workers deployment instructions.
