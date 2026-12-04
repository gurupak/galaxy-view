# Galaxy View

An interactive 3D journey that starts in our solar system and zooms out to the Milky Way and the Local Group.

```bash
npm install
npm run dev        # http://localhost:3000  (first visit compiles three.js; use `npm run build && npm start` for real speed)
```

## What's real

- **Time:** 1× is the real clock. Speed steps: 1 min/s, 1 hour/s, 1 day/s, 1 week/s, 1 month/s, 1 year/s. Press `N` to jump back to now.
- **Planet positions:** NASA/JPL *Keplerian Elements for Approximate Positions of the Major Planets* (valid 1800–2050), `src/lib/ephemeris.ts`.
- **Rotation and moons:** real sidereal rotation periods; the Moon and Jupiter's Galilean moons use real mean longitudes.
- **Small bodies:** about 3,200 of the largest asteroids, Jupiter trojans, centaurs and Kuiper belt objects from the NASA/JPL Small-Body Database (`npm run fetch:small-bodies`).
- **Light time:** each planet card shows its live distance from Earth, how long its light takes to reach us, and travel times.
- **Sky:** a real all-sky star map, oriented by converting each view direction to galactic coordinates.

In the Solar System view distances are compressed so everything fits on screen. The dusty disc on the splash page is artistic, matching the opening reference.

## Zooming out

Scroll out past Neptune (or press `G`, or the Milky Way button) and the view hands over to a true-scale zoom. `1`–`6` jump between stops; `G` comes back.

- **True-scale Solar System:** real orbits in AU, the Kuiper belt from the JPL Small-Body Database, Voyager 1 and 2 at their real distances today, the heliopause (~120 AU) and the Oort cloud (shown as a schematic: it has never been seen directly).
- **Nearby stars:** 29,811 HYG stars in 3D (everything within 300 ly plus luminous stars to 1,500 ly), each lit by its real luminosity and its real distance from the camera (`npm run build:nearby`).
- **Milky Way:** a particle model on the spiral arms fitted to maser parallaxes by Reid et al. 2019, with a 5 kpc bar at 27°, bulge, exponential disc and dust lanes, in the real galactic frame: the Sun on the Orion Spur 26,670 ly from Sagittarius A*, with the planets' plane tilted ~60° to the disc. Nobody has photographed our galaxy from outside, so this is a model.
- **Local Group:** Andromeda, Triangulum, the Magellanic Clouds and dwarf galaxies at real distances, directions and disc orientations.

Each scale is its own layer drawn with 1 world unit = the camera distance, with offsets worked out in double precision on the CPU (a floating origin), so AU and millions of light years share one view without jitter.

## Auth

Sign-in uses [Better Auth](https://better-auth.com) with email and password, stored in Lakebase Postgres on [Neon](https://neon.com). The repo is linked to the Neon project in `neon.ts`; `.neon` and `.env.local` stay on your machine.

```bash
npm i -g neon && neon login
neon link                    # pick the project, branch production; pulls DATABASE_URL(_UNPOOLED) into .env.local
# add BETTER_AUTH_SECRET (openssl rand -base64 32) and BETTER_AUTH_URL to .env.local, see .env.example
npm run db:migrate           # creates user, session, account, verification, jwks, guest_claim
npm run dev
```

The app uses the pooled `DATABASE_URL`; `db:migrate` uses the direct `DATABASE_URL_UNPOOLED`. For a throwaway database per feature, `neon checkout <name> --create` creates a branch and pulls its env. Offline, `npm run db:up` still starts Postgres in Docker; point `DATABASE_URL` at it.

- `src/proxy.ts` sends signed-out visitors from `/learn`, `/dashboard` and `/profile` to `/sign-in`, and gives guests a `gv_anon` id. The member layout re-checks the session against the database.
- At sign-up, the guest's `gv_anon` id is written to `guest_claim` with the new user id and the cookie is cleared, so the progress service can move guest progress onto the account.
- The FastAPI backend shares the same database and authenticates requests with a Bearer JWT. On the Next.js side, `getApiToken()` in `src/lib/auth/session.ts` returns a 15-minute token for the signed-in user. FastAPI verifies it with the public keys at `/api/auth/jwks` (EdDSA, issuer and audience = `BETTER_AUTH_URL`):

```python
import jwt  # pip install "pyjwt[crypto]"

jwks = jwt.PyJWKClient(f"{BETTER_AUTH_URL}/api/auth/jwks")

def current_user_id(token: str) -> str:
    key = jwks.get_signing_key_from_jwt(token)
    claims = jwt.decode(token, key, algorithms=["EdDSA"], issuer=BETTER_AUTH_URL, audience=BETTER_AUTH_URL)
    return claims["sub"]  # = "user"."id"
```

## Nova, the AI teacher

Nova lives in `backend/`, a FastAPI service built on the OpenAI Agents SDK. It shares the Neon database (its tables are `nova_*`) and verifies users with the Better Auth JWT. Members ask Nova from `/learn` or from the **Ask Nova** panel in the explorer, where its answers can fly the camera, change time speed and reset the view. Guests see the sign-up gate.

```bash
cd backend
cp .env.example .env          # then put your DEEPSEEK_API_KEY in backend/.env yourself
uv sync
uv run uvicorn galaxy_backend.main:app --reload --port 8000
uv run pytest                 # runs against a fake model, no key or network needed
```

The Next.js app calls it through `src/app/api/nova/[...path]/route.ts`, which swaps the session cookie for a 15-minute JWT, so the browser never holds a token. Set `NOVA_API_URL` in `.env.local` if the backend is not on `http://localhost:8000`.

- **Swappable model.** Agents ask `get_model(role)` in `backend/src/galaxy_backend/llm.py` for a `chat`, `guard`, `quiz` or `reasoning` model. DeepSeek is plugged in through `OpenAIChatCompletionsModel` and its OpenAI-compatible base URL. To switch, change `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL_*` in `backend/.env`. Tracing to OpenAI is off.
- **Guardrails.** Before the model: a length cap, per-minute and daily limits, prompt-injection patterns and email/phone redaction (code), then a topic and safety classifier that runs before Nova starts. During the run: four validated tools (reference facts, fly to, set time, reset view), at most 8 scene commands and 6 turns. After the model: a link allow-list (code) and a grounding check against the NASA facts Nova looked up. A rejected answer is retracted and regenerated once, then replaced with an honest "I'd rather not guess". Trips are logged in `nova_flag`.
- **Grounding.** Phase 1 uses exact NASA fact sheet values (`backend/src/galaxy_backend/nova/facts.py`) and a strict system prompt. The pgvector source library with citations is phase 2.

## Courses, progress and badges

The course is 4 levels, 16 modules and 66 lessons (`/courses`). Level 1, Stargazer, is fully written: 16 lessons, each with a hook, explain cards, an explorer task, a 5-question quiz, a recap and sources (NASA, NSSDCA fact sheets, IAU, OpenStax Astronomy 2e). Levels 2 to 4 are outlined and show as "coming soon".

- **Content is code.** `backend/content/curriculum/curriculum.yaml` holds the outline, badges and XP values; each written lesson is `backend/content/curriculum/lessons/<slug>.yaml`. Adding a lesson file makes it live; the backend checks every file at startup (`uv run pytest` also checks scene targets).
- **Lessons in 3D.** Every lesson can run on its own page or inside the explorer (`/explore?lesson=<slug>`), where each beat moves the camera and the "Your turn" task is checked from the camera live.
- **Server-side grading.** Quiz answers never reach the browser. Passing (70%) completes the lesson and awards XP once (`learn_xp_event` is an idempotent ledger), module badges, level titles and special badges (First Light, Perfect Orbit, streaks, Grand Tour, Moon Collector, Curious Mind). Deep Field, Light Traveler, Night Sky Live and Tour Guide are listed as coming soon.
- **Live progress.** Changes publish `pg_notify` inside the same transaction, so only committed awards go out. Each API process LISTENs on `DATABASE_URL_UNPOOLED` (Neon's pooler drops LISTEN) and streams events over SSE at `/learn/me/stream`; the dashboard, profile and XP/badge toasts update on every open tab.
- **Guests** get the catalogue and the preview lesson (`earth-in-space`), keyed by their `gv_anon` cookie. At sign-up Better Auth writes `guest_claim`, and the first backend call for the new account replays the guest's lessons, so they start with XP and First Light.
- **Discoveries.** Members' visits to planets and moons in the explorer are recorded for XP and exploration badges.

The browser calls `src/app/api/learn/[...path]/route.ts` (same pattern as Nova's proxy). Tables are `learn_*` and are created on backend startup.

## Data refresh scripts

| Script | What it does |
| --- | --- |
| `npm run fetch:textures` | Downloads Solar System Scope textures into `public/textures/real` |
| `npm run fetch:small-bodies` | Downloads small-body orbits into `public/data/small-bodies.json` |
| `npm run bake:textures` | Re-bakes the procedural dust textures |
| `npm run build:sky` | Rebuilds the far-away star sky from HYG |
| `npm run build:nearby` | Rebuilds the 3D star neighbourhood from HYG |

## Credits

- Planet, Moon, Sun, ring and Milky Way textures: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0
- Orbital data: NASA/JPL Solar System Dynamics
- Stars: [HYG database](https://codeberg.org/astronexus/hyg) v4.0, CC BY-SA 4.0
- Milky Way arms: Reid et al. 2019, ApJ 885, 131
