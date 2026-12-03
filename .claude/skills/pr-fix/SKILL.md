---
name: pr-fix
description: Work through the review agent's findings on a mapstash PR. Triages each Blocking, Suggestion and Nit, fixes the ones that are right and in scope, declines the rest with a reason, runs the checks, pushes one commit, replies on the PR, then runs /pr-review again until nothing is left to act on (at most 3 rounds). Use for "fix the review findings", "address the review", "fix the suggestions and nits", /pr-fix, or right after /pr-review reports in chain mode.
argument-hint: <PR number | PR URL>
---

# PR Fix

Act on what `/pr-review` found, then have it review again. Repeat until the review has nothing left to act on.

This runs in the main session, not a fork, because it edits, commits and pushes the PR's branch.

- Repo: `danielmarcgardner/mapstash`. If `gh auth status` fails, ask the user to run `! gh auth login` and stop.
- No Trello writes; `/pr-review` comments on the card. Never merge; that's `/trello-merge`, when the user asks.

## 1. Target
`$ARGUMENTS` is a PR number or URL. Without one, use the current branch's PR: `gh pr view --json number -q .number`.

- If there are uncommitted changes (ignore untracked `.claude/worktrees/`), stop and ask what to do with them.
- If the PR's head branch isn't checked out (`gh pr view N --json headRefName -q .headRefName` vs `git branch --show-current`), ask before switching: another session may be using this checkout, and a worktree is safer then. Once confirmed, run `gh pr checkout N`.
- `git pull --ff-only` so you start from the pushed head.

## 2. Collect the findings
```bash
# Reviews by the review agent; take the newest
gh api repos/danielmarcgardner/mapstash/pulls/N/reviews --paginate \
  | jq -s 'add | map(select((.body | test("^## (✅|❌)")) and (.body | contains("by review agent")))) | last | {id, body, html_url, commit_id}'
# Its inline comments (line is null on outdated comments, so fall back)
gh api repos/danielmarcgardner/mapstash/pulls/N/reviews/<id>/comments --paginate \
  --jq '.[] | {path, line: (.line // .original_line), body}'
# This skill's earlier replies
gh api repos/danielmarcgardner/mapstash/issues/N/comments --paginate \
  --jq '.[] | select(.body | startswith("## Review fixes (round")) | .body'
```
- If there's no review-agent review yet, run `/pr-review N` first and collect again.
- Set the round `n` to 1 plus the number of earlier `## Review fixes` comments.
- A finding is each inline comment, plus each `path:line` item in the review body that isn't already an inline comment (the Blocking summary repeats them), including those under "Outside this PR". Keep its severity (Blocking, Suggestion or Nit).
- Drop findings already marked **declined** in an earlier `## Review fixes` comment, unless the new review gives new evidence. Don't redo them.
- If nothing is left, skip to step 7.

## 3. Triage
Read the code each finding points at, at the current head, and the code around it. Then pick one:

- **Fix** when the finding is correct and in scope. Every Blocking finding gets fixed, unless it's wrong.
- **Decline** with a one-line reason when it's wrong (give the evidence, e.g. the spec or line that already handles it), out of scope (anything under "Outside this PR"), or covered by a planned Trello card (name the card).
- **Ask** the user, with one `AskUserQuestion` covering all such findings, only when the fix is a product or design choice that's genuinely theirs.

Verify before you agree. A reviewer can be wrong too; a fix for a bug that doesn't exist is churn.

## 4. Fix
- Make the smallest change that addresses each finding. Don't refactor beyond it.
- When a finding is about behaviour, add or adjust a test that would fail without the fix.
- Run the same checks `/trello-check` runs: rubocop, brakeman and rspec in Docker, and client eslint and `tsc`. Follow its Docker notes: the `PATH` fix for `docker-credential-desktop`, and `DATABASE_URL` overridden to the test db for rspec.
- `/trello-check`'s client step includes vitest. Check its exit code and look for "Unhandled Errors" in the output, not just the pass count.
- Never weaken or delete a test to get green. If a test looks wrong, ask the user.
- If a check fails in a way you can't fix within the PR's scope, stop and report.

Commit once, staging by path (not `git add -A`), then push:
```bash
git commit -F - <<'EOF'
Address review: <short summary>

<attribution trailer your instructions require>
EOF
git push
```
Don't use `--no-verify`, don't amend, and never force-push. If every finding was declined, there's no commit; still reply (step 5).

## 5. Reply on the PR
Post one comment. Write it to a file in your scratchpad, then `gh pr comment N --body-file <file>`:
```
## Review fixes (round n)

- `path:line` (Blocking): fixed (<short sha>)
- `path:line` (Suggestion): declined: <one-line reason>
- `path:line` (Nit): fixed (<short sha>)
```
Use the short sha from `git rev-parse --short HEAD`. Put any non-user `@` handle in backticks.

## 6. Loop
If this round committed nothing (every finding was declined), stop here: a re-review of the same code would only post a duplicate review.

Otherwise run `/pr-review N`. It re-reviews the new head, checks the earlier findings and skips the ones you declined. Its report ends by suggesting `/pr-fix`; you're already running it, so just carry on. Go back to step 2 with `n + 1`.

Stop when:
- the new review has nothing left to act on (no findings, or only ones already declined), or
- this run has done 3 rounds. The limit is per run (round numbers keep counting across runs in the PR comments); if the user starts `/pr-fix` again afterwards, it gets 3 more. Report what's left instead of starting a fourth. Never loop forever.

Also stop and report if CI (`gh pr checks N`) fails in a way you can't fix within the PR's scope.

## 7. Report
Reply with:
- the number of rounds run;
- each finding fixed, with its `path:line` and sha, and each declined, with its reason;
- anything left open after the last round;
- the final verdict, the review URL and the CI status (`gh pr checks N`).

Don't merge. Merging stays with `/trello-merge`, run when the user asks.
