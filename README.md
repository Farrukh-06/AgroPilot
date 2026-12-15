# AgroPilot

Multi-tenant agricultural business management SaaS (Next.js, Supabase).

1. Copy `.env.example` to `.env.local` and fill in the Supabase URL and publishable key.
2. `npm install` then `npm run dev`.
3. In Supabase, set Auth > URL Configuration: Site URL and add `<site>/auth/callback` to Redirect URLs.

Never put the Supabase service-role key in this app.
