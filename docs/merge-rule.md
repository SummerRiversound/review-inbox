# When my PR can merge, and what to do next

My PRs judges each open PR of yours by four separate facts, then works out whose turn it is and the one next step. The code is `paseo/shared/axes.ts`; [merge-rule-cases.json](merge-rule-cases.json) holds the cases every implementation of this rule must pass, so a tool outside this repository that merges by the same rule can test itself against the same file.

## The facts

- **Each reviewer**: approved; a blocking finding not answered yet; asked again after a fix (their turn); fixed but not asked again (your turn); comments only; asked but not reviewed yet. Bots are not reviewers.
- **Threads**: unresolved threads you have not answered, split into P0-P2 findings (from anyone), other findings from people, and other findings from bots; plus threads you answered but did not resolve.
- **CI**: passed, failing, failing only on known base failures, running, or no checks. Only the newest run of each check counts, so a run a newer run of the same check replaced does not fail the PR. A check counts as a known base failure when it also fails on another of your open PRs into the same base branch.
- **Mergeability**: clean, in conflict, behind a base that must be up to date, or not computed yet.

## The merge rule

Two settings shape it: the approver (`mergeApprover`) and the label of the PR description line that names the door (`mergeDoorLabel`, such as `Door:`, followed by `one-way` or `two-way`).

1. **Approvals.** A one-way door needs the approver's approval. A two-way door, a PR with no door line, or any PR when either setting is empty, needs any one person's approval. Only an approving review counts; a comment saying it approves does not, as GitHub's own count does not.
2. **Blocking findings.** A reviewer who left a P0-P2 finding or requested changes must approve again after it, whether the thread was resolved or not. A finding is P0-P2 when the first line of its thread names P0, P1 or P2, or a line of its review body opens with that mark (a sentence saying no P1 issue was found does not count); auto review's own blocker and major marks count the same.
3. **Asked again.** A reviewer you asked to review again is their turn: an approval they gave before does not count until they review again, as GitHub's reviewer list shows them as pending. A blocking finding of theirs waits for that new review; otherwise the PR waits on them only while no approval the rule asks for is in.
4. **Minor findings.** P3, nits and other comments need a fix or an answer, not a new approval.
5. **Bot findings.** A review bot's finding needs a fix or an answer, and a resolve; nobody has to approve again. A bot's P0-P2 is answered before anything else, like a person's.
6. **Resolve left.** A thread you answered but did not resolve does not hold the merge: resolve it before or as you merge.
7. **CI.** Failing checks that are all known base failures do not hold the merge: run the checks locally instead. GitHub's own requirement for more approvals (a branch needing two) still holds it.

## The next step

The first row that applies is the PR's next step.

| Order | When | Next step | Whose turn |
|---|---|---|---|
| – | Draft / in the merge queue | none | Draft / Ready to merge |
| 1 | Merge conflict | Resolve the conflict | Mine |
| 2 | An unanswered P0-P2 finding, from a person or a bot | Answer P0-P2 | Mine |
| 3 | A blocking finding fixed, its reviewer not asked again | Ask them to review again | Mine |
| 4 | CI failing, not only on known base failures | Fix CI | Mine |
| 5 | An unanswered P3, nit or bot thread | Answer it | Mine |
| 6 | Approvals the rule asks for are missing | Wait for them | Reviewer |
| 7 | Behind a base that must be up to date | Update the branch | Mine |
| 8 | Threads answered but not resolved | Resolve them | Ready to merge |
| 9 | Anything else | Merge; after local checks when CI fails only on known base failures; once CI ends when it runs | Ready to merge |

A conflict comes first because resolving it makes a new commit, which CI and the reviewers judge again.

## Not covered

- A PR that changes only documents still needs an approval here: My PRs does not read a PR's file list.
- The PR is judged from the last 30 reviews and the first 100 threads, plus each reviewer's latest approval or change request.
