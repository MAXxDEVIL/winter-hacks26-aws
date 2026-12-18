# CHOPFRAME frontend

Mobile-first React application for turning cooking videos into structured recipes.
The UI follows [DESIGN.md](./DESIGN.md).

## Status

Foundation in place:

- toolchain (Vite, React, TypeScript strict, Tailwind v4, ESLint, Prettier, Vitest)
- shared neobrutalist shell/components and lazy routes (`/`, `/upload`, `404`)
- typed API adapter + Zod schemas for the provisional prompt contract
- TanStack Query provider
- MSW mock handlers (explicit opt-in via `VITE_USE_MOCK_API=true`)

Not built yet: real upload/record flow, S3 presign+PUT wiring in UI, job polling UI, recipe view/editing, Playwright e2e, deployment.

## Setup

```bash
npm install
cp -n .env.example .env.local
npm run dev
```

## Environment

All `VITE_` values are public.

- `VITE_API_BASE_URL` - set to `https://wv6ky3jd3m.execute-api.ap-south-1.amazonaws.com` in `.env.local` for real API mode. Use `http://localhost:5173` for local development.
- `VITE_USE_MOCK_API` - `true` enables local MSW mock API. Default `false`.
- `VITE_MAX_UPLOAD_MB` - client-side upload size limit (MB).

Mock mode is explicit. Production builds refuse mock mode unless
`VITE_ALLOW_MOCK_API_IN_PROD=true` is set intentionally.

## API contract (adapter)

1. `POST /upload` reserves a job with file metadata, browser UUID and a per-selection idempotency key.
2. `PUT {upload_url}` sends the exact file to S3 with its signed content type and `If-None-Match: *`.
3. `GET /status/{job_id}` polls until completion, failure or expiry.
4. `GET /recipe/{job_id}` retrieves the recipe and temporary playback URL.

Both GET requests require the job's bearer token from browser history. Treat tokens and signed URLs as private.
Deleting history removes local job access. Mock mode uses a separate mock origin.

## Scripts

```bash
npm run dev
npm run build
npm run lint
npm run test
npm run format
npm run format:check
```

## Checks performed

- Build/typecheck/lint/format pass.
- Vitest passes (UI controls/layout + schema + MSW-backed API client flow).
- Manual browser smoke (previous step): mobile menu keyboard/Escape, no horizontal overflow across tested widths.

## Not verified

- Real backend/CORS/S3 upload.
- Camera/MediaRecorder on real devices.
- Playwright browser flows.
- Production deployment.
