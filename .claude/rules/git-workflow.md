# Git Workflow

Follow this workflow when working on a GitHub Issue:

1. **Identify the GitHub Issue**
   - Find and verify the relevant GitHub Issue.
   - Confirm its Issue ID, type, requirements, and acceptance criteria.
   - Never guess or invent an Issue ID.

2. **Create a Git Branch**
   - Check the current repository state and existing branches.
   - Create a new branch using the Branch Rules.
   - Ensure the branch type and Issue ID match the GitHub Issue.
   - Do not create duplicate branches if an appropriate branch already exists.

3. **Implement Changes**
   - Implement only the changes associated with the specified Issue.
   - Follow the issue requirements and acceptance criteria.
   - Follow the repository's existing coding conventions and architecture.
   - Do not introduce unrelated changes.

4. **Create Git Commits**
   - Create commits using the Commit Rules.
   - Every commit must reference the same Issue ID as the current branch.
   - Keep each commit focused on one logical change.
   - Do not commit secrets, credentials, or prohibited local files.

5. **Verify Changes**
   - Capture screenshots of the verified result into `audit/<issue-id>/` (gitignored; see `pull-request.md` → Screenshots).
   - Review the Git diff before pushing.
   - Run relevant tests, linting, and build checks.
   - Verify that all acceptance criteria are satisfied.
   - Verify that commit messages follow the required format.
   - Ensure no unrelated or prohibited files are included.

6. **Push the Branch**
   - Push the working branch to the remote repository.
   - Never push directly to protected branches such as `main` or `develop`, unless explicitly authorized.

7. **Create a Pull Request**
   - Create a Pull Request targeting the appropriate base branch according to the repository's branching strategy.
   - Use the PR title format defined in the Pull Request Rules.
   - Select the corresponding PR template based on the GitHub Issue type.
   - Complete all relevant sections and checklist items in the template.
   - Fill the **Ảnh chụp màn hình** section: list every screenshot in `audit/<issue-id>/` with what it shows and how to reproduce it.
   - Include `Closes #<issue-id>` in the PR description.
   - Ensure the PR Issue ID and type match the branch and commits.

8. **Review the Pull Request**
   - Report the PR URL to the user and summarize what changed and what was not verified.
   - Attach the screenshots from `audit/<issue-id>/` to the Claude thread together with the PR URL, since the images are not committed.
   - Review the diff against the issue's acceptance criteria, run tests/typecheck/build, and run the app for UI changes.
   - Wait for CI checks to pass, when checks are configured.
   - Address review comments by pushing new commits to the same branch.

9. **Merge**
   - In this repository the user has **authorized Claude to merge** a Pull Request after Claude has reviewed it and all checks pass (user instruction, 2026-12-04). Without that authorization, Claude stops at step 8 and the user merges.
   - **Squash and merge** is the only allowed merge method (`gh api -X PUT repos/{owner}/{repo}/pulls/{n}/merge -f merge_method=squash`).
   - The squash commit title must follow the commit format `(#<issue-id>) <type>: <message>` (use the PR title).
   - `gh` runs under the user's own account, so PRs opened by Claude are authored by the user, and GitHub does not allow authors to approve their own PRs. The `main` ruleset therefore requires a PR with 0 approvals.
   - After merging, verify that the associated GitHub Issue is closed and delete the merged branch.

### Ruleset for `main`

| Rule | Effect |
|---|---|
| Require a pull request (0 approvals, squash only) | Every change reaches `main` via a squash-merged PR |
| Block force pushes / deletion | `main` history cannot be rewritten or removed |

> The ruleset currently has enforcement **Disabled**. Follow these rules anyway; enable it in GitHub → Settings → Rules when ready.

## Example

Issue: `#5 - Web dashboard nền tảng`

### 1. Create Branch

```bash
git checkout -b feat/5-web-dashboard-foundation
```

### 2. Implement Changes and Commit

```bash
# Implement changes...

git add .
git commit -m "(#5) feat: add vue web dashboard foundation"
```

### 3. Push Branch

```bash
git push -u origin feat/5-web-dashboard-foundation
```

### 4. Create Pull Request

PR title:

```text
(#5) feat: add vue web dashboard foundation
```

PR description:

```text
Closes #5
```

PR template:

```text
.github/PULL_REQUEST_TEMPLATE/feat.md
```

### 5. Review and Merge

Claude:

- Complete the PR checklist.
- Ensure CI checks pass, if any are configured.
- Review the diff and run the app; report the PR URL to the user.
- Merge with **Squash and merge**, keeping the title `(#5) feat: add vue web dashboard foundation` (authorized in this repo).
- Verify that Issue #5 is closed.

## Important Restrictions

- Never create a branch, commit, or Pull Request without a valid GitHub Issue ID.
- Never invent Issue IDs or modify existing issue references.
- Never work on multiple unrelated Issues in the same branch unless explicitly authorized.
- Never commit directly to protected branches such as `main` or `develop` unless explicitly authorized.
- Always follow the repository's existing branching and merging strategy.
- Always use the correct PR template based on the Issue type.
- Never create a Pull Request before verifying the implementation and relevant checks.
- Never create or merge a Pull Request whose **Ảnh chụp màn hình** section neither lists screenshots nor states why they could not be taken.
- Merge only after review and passing checks, only with Squash and merge, and only because the user authorized it for this repository.
- Ask for clarification whenever the Issue, scope, target branch, or intended changes are ambiguous.
- Do not perform destructive Git operations such as `reset --hard`, force push, or branch deletion without explicit authorization.