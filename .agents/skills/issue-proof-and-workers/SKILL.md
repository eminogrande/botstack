---
name: issue-proof-and-workers
description: Emin's standing process rules. Use whenever commenting findings in issues or PRs, deciding what a round of work covers, running code reviews, or dispatching worker sessions/subagents. Covers proof+CoT issue comments, parking small findings, must-have-only rounds, clean deep-thinking reviewers, and which machines get workers.
---

# Issue proof, scope discipline, clean reviews, worker placement

Emin's standing rules. Apply them without being asked again. Pass them to every worker in its brief —
workers on other machines do not have this skill file.

## 1. Findings in issues: proof + CoT, always

Every finding commented in an issue or PR carries:

- **Proof**: the command and its output, `file:line`, a test result, a measurement. No claim without evidence.
- **CoT**: why this is a finding, what alternatives were considered, why this decision was taken.

Write so a later session or a reviewer who was not here can reconstruct the decision. Do this for **all**
issues, not only the big ones. Tell workers the same rule in their task brief.

## 2. Scope: must-haves only, small findings parked

- A round of work covers the must-haves and what was already decided. Nothing improvised.
- Small findings become **new issues**, parked for later discussion — not folded into the current round.
- No over-engineering, especially without approval. When in doubt, park it and ask.

## 3. Reviews: clean workers, deep thinking

- Reviews run on **fresh-context workers with no knowledge of the work** — no parent history, no summary
  of what we think. Give them the artifact (diff, commit, patch) and the brief, nothing else.
- Force deep thinking: effort `max` (or the highest the model offers).
- The point: a reviewer who does not know our reasoning can spot what we overlooked.

## 4. Workers go to the big machines

- Dispatch worker sessions to **pi5-server** and **emino-thinkpad**, not the small VPS this session may run on.
- Check linked environments (`t3_environment_links`); if a machine is not linked, `t3_environment_link`
  with a hint from Emin's words — never ask for a pairing code in chat.
- After a crash: review the crashed sessions on those machines and restart the ones that must continue.
