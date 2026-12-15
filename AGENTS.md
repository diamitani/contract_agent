# AGENTS.md: working agreement for every session in this repo

Read this before changing anything. It keeps every session (human, Claude
Code, Codex, v0 or anything else) oriented the same way.

## What this is

The Artispreneur Contract Agent: a web app (Next.js, this folder) and a Python
backend (`backend/`, FastAPI on AWS Lambda) that drafts, reviews and explains
music-business contracts from a library of 30 templates. Owner: Patrick
Diamitani.

## One agent

There is exactly one AI agent in this product, the **Artispreneur Contract
Agent**. It is built the same way as Artie in artispreneur.com:

- `backend/app/agent/SOUL.md`: who it is and how it thinks. Start here.
- `backend/app/agent/skills/<name>/SKILL.md`: the six checklists it runs.
- `backend/app/agent/path.py`: the one route every request walks
  (listen → plan → check → work → gate → deliver → remember).
- `backend/app/agent/README.md`: how it all fits, in plain English.
- `lib/agent/identity.ts`: the same identity, condensed, for Next.js routes
  that call a model directly.

Do not add a second persona. Any new AI feature either calls the backend
(`/api/agent/*` → `/agent/*`, ideally `POST /agent/run`) or builds its system
prompt with `agentPrompt()` from `lib/agent/identity.ts`.

## The product bar (non-negotiable)

1. **Facts only.** Every name, number, date and percentage in an output comes
   from the artist or the document. Missing facts are `[TO CONFIRM]`, never
   guessed and never an "industry standard" rate.
2. **Drafts are drafts.** Nothing is signed, sent or filed for the artist.
3. **Not a lawyer.** The attorney-review notice stays on every draft and review.
4. **Splits add up.** Each pool totals exactly 100.00%, checked in code
   (`splits.py`), not by the model.
5. **Everything must work.** No dead buttons or stub flows presented as finished.

## Map

| Where | What |
|---|---|
| `app/`, `components/`, `lib/` | Next.js web app (v0-synced) |
| `app/api/agent/[...path]/route.ts` | proxy from the web app to the backend agent |
| `backend/app/agent/` | the agent (see above) and the 30-template library |
| `backend/app/routes/agent.py` | the agent API: `/agent/run`, `/draft`, `/review`, `/explain`, `/chat`, `/skills` |
| `backend/tests/` | backend tests |
| `backend/terraform/` | AWS infrastructure |

## Commands

```bash
# backend tests (no model or AWS needed)
cd backend && pip install -r requirements-dev.txt && AGENT_LLM_PROVIDER=none pytest -q

# frontend typecheck
npm ci && npx tsc --noEmit
```

## Hard rules for changes

- Change the agent's behavior in `SOUL.md` or a `SKILL.md` first; touch code
  only when a rule must be enforced deterministically (then add it to the gate
  in `path.py` and a test).
- Keep the response fields the frontend reads (`reply`, `content`,
  `suggested_template`, `extracted_fields`, `contract_ready`, `deliverables`,
  `model_used`). Add fields; do not rename them.
- Every backend change keeps `pytest` green.
