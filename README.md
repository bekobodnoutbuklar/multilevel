# MULTILEVEL

Free English examination preparation platform for the Uzbekistan Multilevel exam
(Reading, Listening, Writing, Speaking, C1 vocabulary with spaced repetition,
deterministic daily planner, mock exams). No generative AI anywhere:
rule-based algorithms, predefined content and human admin evaluation only.

Stack: Next.js 15 (App Router) + React 19 + TypeScript + Tailwind,
Supabase (Postgres/Auth/Storage/RLS), Zod, Vitest.

## Local development

Prerequisites: Node.js >= 20.9 (22 recommended), npm.

```bash
npm install
cp .env.example .env.local   # then fill in real Supabase values (see below)
npm run dev                  # http://localhost:3000
```

Windows (portable Node): double-click `START-SITE.bat`.

## Environment variables

Copy `.env.example` to `.env.local` and set:

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Settings → API → anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Settings → API → service_role/secret key (server-only!) |
| `NEXT_PUBLIC_SITE_URL` | Public site URL (`http://localhost:3000` locally, Vercel domain in prod) |

Never commit `.env.local` — it is gitignored.

## Fresh Supabase setup (from scratch)

1. Create a new project at supabase.com (any name/region).
2. Apply migrations in order from `supabase/migrations/`
   (`0001` … `0014`, including `00055_fix_trigger.sql`):
   SQL Editor → paste each file in order → Run,
   or with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.
3. Settings → API: copy Project URL, anon key and service_role key into `.env.local`.
4. Authentication → URL Configuration:
   - Site URL: your site URL (localhost or production domain)
   - Redirect URLs: `<site>/auth/confirm`, `<site>/auth/callback`, `<site>/reset-password`

## Deploy to Vercel (from GitHub)

1. Push this repo to GitHub (`.env.local` is ignored — secrets stay local).
2. vercel.com → **Add New → Project** → import the GitHub repo.
3. Environment Variables (Production): the four variables above,
   with `NEXT_PUBLIC_SITE_URL` set to the Vercel domain.
4. Deploy. Then set Supabase Site URL + redirect URLs to the production
   domain (step 4 above) and redeploy if `NEXT_PUBLIC_SITE_URL` changed.

Or from this folder: double-click `DEPLOY.bat`.

## Commands

```bash
npm run dev        # local dev server
npm run build      # production build
npm run typecheck  # tsc --noEmit
npm run test       # Vitest unit tests
npm run verify     # typecheck + lint + test + build
```

## Notes

- Roles are `student` / `admin` only; admins are never created via public
  registration (see `ADMIN_EMAILS` + `grant_admin_by_email` RPC).
- Writing/Speaking are evaluated manually by admins — never automatically.
- Default timezone: `Asia/Tashkent`. UI language: Uzbek (centralised in
  `src/lib/i18n/messages.ts`).
