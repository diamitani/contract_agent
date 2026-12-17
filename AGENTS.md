# AGENTS.md: working agreement for every session in this repo

Read this before changing anything. It keeps every session (human, Claude
Code, Codex, v0 or anything else) oriented the same way.

## What this is

The ArtispreneurContracts Music Contract Agent (powered by Artispreneur): one
Next.js app on Vercel that drafts, reviews and explains music-business
contracts from a library of 30 templates. There is no separate backend. The AI
runs through the Vercel AI Gateway (`ai-gateway.vercel.sh`), with Gemini as a
fallback. Owner: Patrick Diamitani.

## One agent

There is exactly one AI agent in this product. It is built the same way as
Artie in artispreneur.com:

- `lib/agent/SOUL.md`: who it is and how it thinks. Start here.
- `lib/agent/skills/<name>/SKILL.md`: the six checklists it runs.
- `lib/agent/path.ts`: the one route every request walks
  (listen → plan → check → work → gate → deliver → remember).
- `lib/agent/engine.ts`: the work step (template renderer, risk scanner,
  clause glossary, model calls).
- `lib/agent/README.md`: how it all fits, in plain English.

Do not add a second persona. Any new AI feature either calls `runAgent()` from
`lib/agent/path.ts` (over HTTP: `POST /api/agent/run`) or builds its system
prompt with `agentPrompt()` from `lib/agent/identity.ts`.

## The product bar (non-negotiable)

1. **Facts only.** Every name, number, date and percentage in an output comes
   from the artist or the document. Missing facts are `[TO CONFIRM]`, never
   guessed and never an "industry standard" rate.
2. **Drafts are drafts.** Nothing is signed, sent or filed for the artist.
3. **Not a lawyer.** The attorney-review notice stays on every draft and review.
4. **Splits add up.** Each pool totals exactly 100.00%, checked in code
   (`lib/agent/splits.ts`), not by the model.
5. **Everything must work.** No dead buttons or stub flows presented as finished.

## Map

| Where | What |
|---|---|
| `app/`, `components/` | the web app screens (v0-synced) |
| `app/api/agent/[...path]/route.ts` | the agent API: `run`, `draft`, `review`, `explain`, `chat`, `skills`, `templates`, `healthz` |
| `lib/agent/` | the agent (see above) |
| `lib/agent/library-data/` | the 30-template library (contracts, templates, questionnaires, schema) |
| `tests/` | agent tests (vitest, no model or network needed) |

## Commands

```bash
npm ci
npm test              # agent tests
npx tsc --noEmit      # typecheck
```

## Hard rules for changes

- Change the agent's behavior in `SOUL.md` or a `SKILL.md` first; touch code
  only when a rule must be enforced deterministically (then add it to the gate
  in `lib/agent/path.ts` and a test).
- Keep the response fields the frontend reads (`reply`, `content`,
  `suggested_template`, `extracted_fields`, `contract_ready`, `deliverables`,
  `model_used`). Add fields; do not rename them.
- The agent reads `SOUL.md`, `skills/` and `library-data/` from disk at run
  time. `next.config.mjs` (`outputFileTracingIncludes`) ships them to Vercel.
  If you add a new folder the agent reads, add it there too.
- Every change keeps `npm test` and `npx tsc --noEmit` green.
