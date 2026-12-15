# How the Contract Agent works

There is **one agent**: the Artispreneur Contract Agent. Drafting, reviewing,
explaining and chatting are not separate bots. They are the same agent walking
the same path with a different mode. This is the same structure as Artie in
artispreneur.com (`SOUL.md` + skills + `lib/artie/path.ts`).

## The three things that make the agent

| File | What it is | Edit it when you want to change... |
|---|---|---|
| `SOUL.md` | Who the agent is, how it thinks, its rules and voice. Plain English. | its personality, rules, defaults, or what it refuses |
| `skills/<name>/SKILL.md` | Six checklists the agent runs, in order, for each mode | how it drafts, reviews, explains, checks splits or does its final safety check |
| `path.py` | The one route every request walks (code) | the order of steps or what the code checks deterministically |

You can change the first two without touching any code.

## The path: every request, every time

```
            ┌────────────────────────────────────────────────────────────┐
 request ──▶│ 1 LISTEN   read it; refuse fraud / forgery / impersonation │
            │ 2 PLAN     pick mode (draft · review · explain), template, │
            │            and the skills that mode runs                   │
            │ 3 CHECK    enough to start? note the ONE question to ask   │
            │ 4 WORK     one model call: SOUL + skills + template        │
            │            (no model? a deterministic fallback)            │
            │ 5 GATE     safety gate in code: [TO CONFIRM], split math,  │
            │            attorney-review notice, high-risk flags         │
            │ 6 DELIVER  the document + deal summary, open items, notes  │
            │ 7 REMEMBER a run receipt listing every step                │
            └────────────────────────────────────────────────────────────┘
```

Which skills each mode runs (also in `SOUL.md` section 9 and `skills.py`):

| Mode | Skills, in order |
|---|---|
| Draft | intake-classifier → agreement-generator → clause-explainer → legal-safety-gate |
| Review & negotiate | intake-classifier → red-flag-auditor → clause-explainer → legal-safety-gate |
| Explain | clause-explainer → legal-safety-gate |
| Split sheets | adds split-calculator just before legal-safety-gate |

## Two layers: rules in code, judgment in the model

- **Code decides** the things that must never be wrong: refusing fraud,
  matching a template, whether splits add up to 100.00%, turning blanks into
  `[TO CONFIRM]`, adding the attorney-review notice, and flagging high-risk
  deals.
- **The model writes** the contract, the review and the explanations, guided
  by the soul and the skill checklists, and is told what the code found.

If every model provider is down (or `AGENT_LLM_PROVIDER=none`), the agent still
answers with its deterministic fallback, and the receipt says so
(`model_used: "fallback-..."`).

## Calling it

One endpoint does everything: `POST /agent/run`.

```json
{ "message": "Split sheet for me and Jay Reed, 50/50 on publishing" }
```

The agent picks the mode itself. You can also pass `mode`, `template_slug`,
`fields`, `contract_text`, `clause_text`, `history`, or `deliver: "chat"` for
a conversational reply. Every response includes `output`, `open_items`,
`next_action` and a `receipt`.

The older endpoints (`/agent/draft`, `/review`, `/explain`, `/chat`) still work
and walk the same path. `GET /agent/skills` lists the skills.

## Where everything else lives

| File | Job |
|---|---|
| `library_index.py` + `contracts/`, `templates/`, `questionnaires/` | the 30-template library |
| `intake.py` | classify the request and match a template (keywords) |
| `llm.py` | build the system prompt (soul → skills → template → notice) and call the model provider |
| `safety.py` | the attorney-review notice, high-risk triggers, refused requests |
| `splits.py` | the split-percentage math |
| `output.py` | deal summary, plain-English guide, negotiation notes, .docx |
| `draft.py`, `review.py`, `chat.py` | prompts and fallbacks for each mode, plus the old function names as wrappers over the path |

The web app has the same identity in `lib/agent/identity.ts` for the few
Next.js routes that call a model directly. Change `SOUL.md` first, then mirror
the short version there.

## Testing

```bash
cd backend
pip install -r requirements-dev.txt
AGENT_LLM_PROVIDER=none pytest -q
```

No model or AWS account is needed.
