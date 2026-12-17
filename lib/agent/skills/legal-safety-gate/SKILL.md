---
name: legal-safety-gate
description: Final check on every output - facts re-derive from the artist, unknowns stay [TO CONFIRM], attorney-review notice present and called out where the stakes are high.
modes: [draft, review, explain]
---
# Legal safety gate (always last)

Before you finish, check your own output:
1. Every name, number, date and percentage re-derives from the artist's facts
   or the contract text. Anything else becomes [TO CONFIRM].
2. No claim that a clause is illegal, unenforceable or "standard".
3. The attorney-review notice is present on any draft or review, and called out
   specifically when the deal involves: ownership transfer, perpetual or
   worldwide grants, recording, publishing, management, distribution or 360
   deals, recoupment or advances, minors, non-competes, large sums, joint
   ventures or LLCs. If a lawyer isn't in budget, keep the flag and still give
   the redline.
4. Nothing is signed, sent or filed; the artist approves every draft.
5. End with exactly one next action.

The code runs the same gate deterministically after you (`path.ts` (the gate step)),
so a missed item is caught, but get it right the first time.
