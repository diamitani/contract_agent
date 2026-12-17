# The Music Contract Agent (plain-English guide)

There is **one** agent. It lives in this folder and runs inside the Next.js app
on Vercel. The AI part goes through the Vercel AI Gateway. Nothing else to host.

## The pieces

| File | What it is | Edit it when… |
|---|---|---|
| `SOUL.md` | Who the agent is and the rules it never breaks | you want to change how it thinks or speaks |
| `skills/<name>/SKILL.md` | Six short checklists (intake, drafting, red flags, explaining, splits, safety) | you want to change one step of the work |
| `path.ts` | The route every request walks | you add a rule that must be enforced in code |
| `engine.ts` | The doing: fills templates, scans for risk, calls the model | you change drafting or review behavior |
| `splits.ts` | Split math (each pool must be exactly 100.00%) | rarely |
| `soul.ts`, `skills.ts` | Load SOUL.md and the skills from disk | rarely |
| `library-data/` | The 30 contract templates and their questionnaires | you add or fix a template |

## The path (7 steps)

1. **Listen**: read the ask. Refuse fraud, forging, tax evasion.
2. **Plan**: choose the mode (draft, review or explain) and the skills to run.
3. **Check**: enough facts? If not, ask ONE question instead of guessing.
4. **Work**: the engine drafts, reviews or explains. If the AI is down, code-only fallbacks run.
5. **Gate**: in code, not by the model. Blanks become `[TO CONFIRM]`, bad splits are flagged, the attorney notice is added.
6. **Deliver**: as a document or as a chat reply (same agent, different delivery).
7. **Remember**: a receipt (run id, steps, skills) so any answer can be traced.

## Try it

```bash
npm test                      # no AI key needed
curl -X POST localhost:3000/api/agent/run -H 'content-type: application/json' \
  -d '{"message":"Split sheet for me and Jay, 50/50"}'
curl localhost:3000/api/agent/skills
```

## Environment

`AI_GATEWAY_API_KEY` turns on the Vercel AI Gateway. Without it the agent falls
back to Gemini (`GEMINI_API_KEY`), and without either it still drafts from the
template library with no AI.
