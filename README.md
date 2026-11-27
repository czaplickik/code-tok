# CodeTok

Code review as TikTok. A Claude Code plugin that reviews a pull request, then shows every finding as a full-screen card in a vertical, scrollable feed. You tap the comment icon on the findings worth posting, optionally mark some as "wait for author", hit send, and Claude posts them to the PR after you confirm in chat.

Works with **GitHub** and **Azure DevOps** pull requests, and with a plain local diff.

## Screenshots

**Intro card:** what the PR is about before you start scrolling.

![Intro card with PR title, author, branches, size and severity breakdown](docs/screenshots/01-intro.png)

**A finding:** marked to be posted as a PR comment and as "waiting for author".

![A finding card marked for a PR comment and "waiting for author"](docs/screenshots/02-finding.png)

**Summary:** everything that will go to the PR, sent to Claude in one click.

![Summary screen listing the comments and vote going to the PR](docs/screenshots/03-summary.png)

**After sending:** the feed clears and waits for the next review.

![Waiting screen after sending: nothing left to scroll](docs/screenshots/04-sent.png)

## Install

```bash
claude plugin marketplace add czaplickik/code-tok
claude plugin install code-tok@code-tok --scope user
```

Or inside Claude Code: `/plugin marketplace add czaplickik/code-tok`, then `/plugin install code-tok@code-tok`.

## Use

```text
/code-tok https://github.com/owner/repo/pull/42
/code-tok https://dev.azure.com/org/project/_git/repo/pullrequest/5
/code-tok            # reviews your local diff against the base branch
```

The feed opens at `http://localhost:4269`, in the Claude Desktop browser pane when available, otherwise in your browser.

| Action | Mouse | Key |
| --- | --- | --- |
| Next / previous finding | scroll | ↓ / ↑ |
| Comment on PR | comment icon, double-click | L |
| Edit comment text | | E |
| Mark "wait for author" | person-with-clock icon | W |
| Go to summary | list icon | S |
| Open PR | link icon | P |

On the summary screen, **Send to Claude** hands your picks back to the chat. Nothing is posted until you say yes there. If any finding is marked "wait for author", Claude also sets that vote (Azure DevOps) or requests changes (GitHub).

## Requirements

- Node.js (the feed is a zero-dependency local server)
- GitHub: [`gh`](https://cli.github.com/), signed in
- Azure DevOps: Azure CLI with the `azure-devops` extension, signed in (`az login --allow-no-subscriptions`)

## How it works

The skill writes `.code-tok/findings.json` in the reviewed repo, starts `server.js`, and waits for your picks in `.code-tok/decisions.json` (add `.code-tok/` to your ignores; the skill does this via `.git/info/exclude`). Try the feed with sample data:

```bash
node plugins/code-tok/server.js plugins/code-tok/examples/findings.json
```
