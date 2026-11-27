---
name: code-tok
description: Code review as TikTok. Reviews the current diff or a PR, writes findings to .code-tok/findings.json and opens the vertical CodeTok feed in the Claude Desktop browser pane. The user picks the findings that should be posted as PR comments. Use when the user types /code-tok or asks for a "TikTok-style code review".
---

# CodeTok

A code review where the user scrolls through findings like TikTok videos. Picking a finding (comment icon) means "post this as a PR comment".

Write everything in the feed (titles, change, body, comment, tags) in English.

The server, page and helper scripts ship with this plugin under `${CLAUDE_PLUGIN_ROOT}`. Paths below use it; quote them in shell commands since the path may contain spaces. Requires Node; `gh` for GitHub PRs, `az` with the `azure-devops` extension for Azure DevOps PRs.

## 1. Review

Pick the target:
- a GitHub PR number or URL: get the diff with `gh pr diff <nr>` and metadata with `gh pr view <nr> --json number,headRepository,title,author,url`,
- an Azure DevOps PR URL (`dev.azure.com/{org}/{project}/_git/{repo}/pullrequest/{id}`): follow **Azure DevOps** below,
- no argument: use `git diff` against the base branch (`git merge-base HEAD origin/main`, or `main`).

Do a normal correctness-focused review: bugs, security, races, edge cases. Add a few nits so the feed has something to scroll. Don't invent findings; each must point at a real line in the diff.

### Azure DevOps

Parse `org`, `project`, `repo` and `id` from the URL (URL-decode them; project and repo names may contain spaces).

**Auth.** Use one of these, in order:
1. `az` with the `azure-devops` extension, if installed and signed in (`az account show` succeeds, or `AZURE_DEVOPS_EXT_PAT` is set).
2. Otherwise the REST API with `curl -s -u ":$AZURE_DEVOPS_EXT_PAT"`. If that variable isn't set, stop and ask the user to create a PAT (scope: Code, Read & Write) and export it as `AZURE_DEVOPS_EXT_PAT` in their shell, or to install `az` (`brew install azure-cli && az extension add --name azure-devops && az login`). Never ask them to paste the token into chat, and never print it.

**Metadata.**
- az: `az repos pr show --id <id> --org https://dev.azure.com/<org> -o json`
- REST: `GET https://dev.azure.com/<org>/<project>/_apis/git/repositories/<repo>/pullrequests/<id>?api-version=7.1`

Use `title`, `createdBy.displayName`, `createdBy.uniqueName`, `sourceRefName`, `targetRefName`, `lastMergeSourceCommit.commitId`, `lastMergeTargetCommit.commitId`.

**Diff.**
- If the current folder is a clone of this repo (`git remote -v` shows the same `dev.azure.com/<org>/<project>/_git/<repo>`), `git fetch origin <sourceRefName> <targetRefName>`, then `git diff <targetCommit>...<sourceCommit>`, and `git blame` on `<sourceCommit>`.
- Otherwise don't clone (git over HTTPS usually has no ADO credentials, and an `az` bearer token gets 403 on git). Use the helper, which goes through `az devops invoke`:
  `python3 -I "${CLAUDE_PLUGIN_ROOT}/scripts/ado_fetch.py" <org> <project> <repo> <id> <scratchpad>/ado/pr<id>`
  It writes `pr.diff`, `meta.json` (head/base commits, changed files) and full `base/` and `head/` copies of each changed file. Read other repo files when needed with `az devops invoke --area git --resource items --route-parameters project=<project> repositoryId=<repo> --query-parameters path=<path> versionDescriptor.version=<head> versionDescriptor.versionType=commit includeContent=true`.
  Line numbers in findings refer to the `head/` file. For `blame`, use the last commit touching the file: `--resource commits --query-parameters searchCriteria.itemPath=<path> searchCriteria.itemVersion.version=<head> searchCriteria.itemVersion.versionType=commit searchCriteria.$top=1`.

The `.code-tok/` folder goes in the clone, or in `<scratchpad>/ado/pr<id>` when there is none. Strip a leading UTF-8 BOM before parsing `az devops invoke` JSON output.

**findings.json** for ADO: set `"provider": "azure"`, `"url"` to the PR URL as given, `"repo": "<project>/<repo>"`, `"pr": <id>`, and `"author": { "login": "<uniqueName without @domain>", "name": "<displayName>" }`. Leave out `avatarUrl` (ADO avatars need auth, so the feed shows initials).

**Posting** (after the user's explicit "yes"): one thread per comment, with this body:

```json
{
  "comments": [{ "parentCommentId": 0, "content": "<comment>", "commentType": 1 }],
  "status": 1,
  "threadContext": {
    "filePath": "/<file>",
    "rightFileStart": { "line": <line>, "offset": 1 },
    "rightFileEnd": { "line": <line>, "offset": 1 }
  }
}
```

- az: write the body to a temp file, then `az devops invoke --org https://dev.azure.com/<org> --area git --resource pullRequestThreads --route-parameters project=<project> repositoryId=<repo> pullRequestId=<id> --http-method POST --api-version 7.1 --in-file <file>`
- REST: `curl -s -u ":$AZURE_DEVOPS_EXT_PAT" -H "Content-Type: application/json" -X POST --data @<file> "https://dev.azure.com/<org>/<project>/_apis/git/repositories/<repo>/pullRequests/<id>/threads?api-version=7.1"`

## 2. Write findings

Write `.code-tok/findings.json` in the root of the reviewed repo. Schema (see `${CLAUDE_PLUGIN_ROOT}/examples/findings.json`):

```json
{
  "title": "PR or branch title",
  "repo": "owner/name",
  "pr": 42,
  "url": "https://github.com/owner/name/pull/42",
  "author": { "login": "pr-author", "avatarUrl": "optional" },
  "sourceBranch": "feature/x",
  "targetBranch": "main",
  "createdAt": "ISO 8601, when the PR was opened",
  "stats": { "files": 3, "additions": 40, "deletions": 12 },
  "summary": "1-2 plain sentences on what the PR does overall (shown on the intro card)",
  "findings": [
    {
      "id": "1",
      "file": "src/a.ts",
      "line": 58,
      "severity": "blocker | important | nit",
      "title": "short, catchy TikTok-style title (max ~60 chars)",
      "change": "1 sentence: what the change does at this spot, e.g. 'adds payment retry after a timeout.'",
      "body": "the problem in 1-2 sentences",
      "comment": "plain, professional PR comment text, no jokes",
      "snippet": "3-8 lines from the diff; lines starting with + or - get colored",
      "blame": { "login": "who last changed this line", "date": "ISO 8601", "commit": "sha" },
      "tags": ["1-2 bug-type hashtags, e.g. security, racecondition, precision, readability"]
    }
  ]
}
```

The feed opens with an intro card built from the PR fields above; fill as many as you can, missing ones are just hidden.
- GitHub: `gh pr view <nr> --json author,url,headRefName,baseRefName,createdAt,changedFiles,additions,deletions`.
- Azure DevOps: `sourceRefName`, `targetRefName` and `creationDate` from the PR metadata; count `files`, `additions` and `deletions` from the diff (`pr.diff` from the helper: lines starting with `+`/`-`, excluding `+++`/`---`).
- Local diff: current branch and base branch, `git diff --shortstat` for stats, no `createdAt`.

For a PR, take author and URL from `gh pr view <nr> --json author,url`. For a local diff, omit `pr`, `repo` and `url`, and set `author.login` to `git config user.name`.

Get `blame` from `git blame -L <line>,<line> --porcelain <file>` on the PR branch: `author-mail` without the domain (or `author`) as `login`, `author-time` as the date, and the sha from the first line. If the line is uncommitted or blame fails, omit `blame`; the feed then shows the PR author.

Tags name the bug type (no `#`, lowercase, no spaces). `comment` must be professional, since it goes to the PR.

Add `.code-tok/` to the reviewed repo's `.git/info/exclude` so it never gets committed.

## 3. Show the feed

1. If something already listens on port 4269, kill it (`lsof -ti :4269 | xargs kill`).
2. Start the server in the background from the reviewed repo's root:
   `node "${CLAUDE_PLUGIN_ROOT}/server.js" .code-tok/findings.json` (Bash with `run_in_background: true`).
3. Open `http://localhost:4269` in the Claude Desktop browser pane (`mcp__Claude_Browser__preview_start` with `url`). If that tool isn't available, give the user the link. If a CodeTok tab is already open (e.g. showing the "0 new findings" waiting screen), it notices the new review within a few seconds and reloads itself, so just bring the pane to front.
4. Start the Done watcher with Bash `run_in_background: true`, from the same folder:
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/wait-done.js" .code-tok/decisions.json`
   It exits (and you get a notification) when the user clicks the send button on the summary screen. If it times out or gets killed, re-arm it.
5. Tell the user in one sentence: scroll, click the comment icon (or L / double-click) on what should go to the PR, then click the send button at the end. No need to type anything in chat.

## 4. After the watcher fires (or the user says "done")

Read `.code-tok/decisions.json`. Show the picked findings (`liked: true`) with their `comment` text, since the user may have edited it (E key). Findings can also be marked `wait: true` (user's "wait for author" icon); `vote` is `"waitForAuthor"` when at least one is. In that case also say which findings were marked and that the PR vote will be set (Azure DevOps: "Wait for author"; GitHub: "Request changes").

Post to the PR only after an explicit "yes" in chat. For Azure DevOps use the **Posting** steps above. For GitHub, add each one as an inline review comment:

```bash
gh api repos/OWNER/REPO/pulls/PR/comments -f body="..." -f commit_id="$(gh pr view PR --json headRefOid -q .headRefOid)" -f path="FILE" -F line=LINE -f side=RIGHT
```

Apply the vote (same explicit "yes" covers it, only if it was listed), after the comments:
- Azure DevOps: `az repos pr set-vote --id <id> --vote wait-for-author --org https://dev.azure.com/<org>`
- GitHub: `gh pr review <nr> --request-changes --body "Requested changes via CodeTok, see inline comments."`

Finally, stop the server.
