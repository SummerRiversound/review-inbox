# Review Inbox

Review Inbox lists the GitHub pull requests waiting for your review, your own open pull requests with what each one needs next, and the issues assigned to you or mentioning you. Each review request comes with a short summary, so you can pick what to review first without opening GitHub.

## What you see

- **The inbox panel.** Open it from the Explorer or the sidebar. The To review tab groups requests asked of you, of your teams, and drafts; the My work tab holds your pull requests, your issues, and places that referenced your work in the last 30 days. Each row shows where it is from, its title, one line of summary, and how long it has waited, in warning colour from 3 days and danger colour from 14. Each group folds from its header. Pressing a row opens its summary, why it was made, its impact with risks marked, and its buttons. Your pull requests are grouped by whose turn it is: yours, ready to merge, the reviewers', drafts. Each leads with its next step and shows its facts as small chips: approvals counted, open threads, CI and the branch; opened, it lists each reviewer and the merge rule's conditions, met or not. The sliders icon at the top picks what rows show: Simple, Full, or the summary, why and impact, CI and threads, and author and size one by one.
- **Auto review at a glance.** A line above the tabs says whether auto review is on, with which reviewer, how many reviews it started today against the daily limit, and what it is doing now. Pressing it shows every option it runs with and a button to the settings; a gear next to refresh opens them too.
- **Buttons that hand work to your agent.** Review with Claude, Address comments, Fix CI, Resolve conflict and Work on this put a request into the focused agent's composer. Nothing is sent until you send it.
- **Acting on an auto review.** An opened review request carries its auto review. A finished one offers Post as comment, Post and approve, Post and request changes, the suggested one in colour, and Discard; each first asks on the row, naming the pull request and the account it posts as, and goes back by itself after 10 seconds. New commits since the review stop a post. The main button becomes Refine in session, which asks the focused agent to work on that pending review with you, and Open on GitHub opens its files. A pending review left on an older commit offers Review again and Discard, a failed review Try again, and a request auto review left alone (too big, or from before auto review was on) Run auto review. A review asked for by hand starts at once, skipping the wait, the size limit and the daily limit, and is not counted against that limit.
- **A count in the sidebar.** The Review inbox row counts the requests waiting for you, coloured by the oldest wait, and opens the inbox on its own screen.
- **A review desk on its own screen.** On a wide window the inbox's screen keeps the panel's two tabs and shows three columns: the tab's sections with their counts, every row of the tab grouped by section, and the picked row in full. Each section folds from its header, and pressing a section on the left moves the list to it, opening it if folded. A search box looks through both tabs. On a narrower window the row opens in the list's place; on a phone the screen is the panel's folding list.
- **Review state on your workspaces.** A workspace whose branch is one of your open pull requests shows a badge on its sidebar row when changes were requested, when it was approved, or when reviews came in since your last commit. Each agent in that workspace gets a button above its composer that lists those reviews with their first line, and Address these reviews puts the request into that agent's composer.
- **New request notices.** Each new review request is announced once: as a device notice on Paseo 0.18 or later, as an in-app toast before that. Pressing the device notice opens the inbox on that request, unfolded and briefly highlighted. Drafts are announced when they become ready.

## How it works

1. Every 10 minutes, or when you press refresh, the plugin reads your lists from GitHub with the `gh` command on the daemon machine.
2. For each review request, Claude Sonnet writes a three-part summary through the `claude` command. When your review is asked again, it also says what changed since your last review.
3. Auto review, when you turn it on, reviews requests asked of you directly, one at a time, once their last commit has settled for the wait you set, up to a daily limit. A Paseo background agent with the provider and model you choose reads the diff and the pull request's description, comments and checks, then the plugin saves its findings as a pending review on GitHub. A pending review is visible only to you until you post it from its row or from GitHub, unless you set finished reviews to be posted as a comment or with their verdict; a pull request that got new commits while the review ran is left pending, and when reviews are posted, that pending review is replaced by a review of the new head once its commits settle. With the second reviewer on, a review with findings is checked against the code before it is saved. Drafts, team requests, pull requests opened by bots, and commits you already reviewed are skipped.

## Setup

- GitHub CLI (`gh`) installed on the machine that runs the Paseo daemon and signed in with access to the repositories you review.
- Claude Code installed and signed in on the same machine, as the `claude` command, for the summaries. Without it, rows show their titles only.
- Paseo 0.17.5 or later. Tested on macOS.
- Settings: search scope (GitHub search qualifiers such as `org:my-org`), review scope (more qualifiers for the review requests alone, such as `-label:wip`), the `gh` account to read as, auto review on or off, the reviewer's provider and model, reviews per day, the wait after the last commit, skills for the reviewer to load, what a finished review becomes (left pending, posted as a comment, or posted with its verdict), the second reviewer, your own words to the reviewer, and the names of the four severities. Auto review is off by default, and finished reviews are left pending by default. Auto review also has Large PRs and Earlier requests (both on by default), Turns (40) and Tools (Read only).

## Data and permissions

- GitHub is read and written with your `gh` sign-in. The only writes are auto review's: its pending review, and, when you set it, posting that review as a comment, an approval or a change request under your name. From a review row you can also post or discard that pending review yourself, each after a confirm on the row.
- Summaries send each pull request's repository, title, size, changed file paths and description to Anthropic through Claude Code under your Claude account, with no tools, none of your Claude Code settings, skills or MCP servers, and no saved session. They are billed to that account.
- An auto review runs as a background Claude agent of the model you chose, in a folder holding the diff, the description, the comments, the checks and a copy of each skill you listed. That content goes to Anthropic. The agent starts with only Read, Grep and Glob, which refuse any path outside that folder, no MCP server but the plugin's answer tool, none of your Claude Code settings files, hooks or plugins, and the Always Ask mode, so it can read that folder and nothing else; every other permission request is refused. A run stops after 30 minutes. It is billed to your Claude account. Auto review refuses other providers, since their tools cannot be held to the folder before they run. The reviewer may take as many turns as the Turns setting allows; a review that runs out fails and says to raise it. With Tools set to All tools, the agent instead starts as an ordinary agent of yours, in your default mode with your own Claude Code settings, tools, skills and MCP servers, so it can run tests and commands and read other repositories, and a pull request's text can then try to steer the commands it runs; permission requests your settings do not already allow are still refused.
- Lists, summaries and auto review state are saved on the daemon machine, in `plugin-data/review-inbox/` inside the daemon's Paseo home (`~/.paseo` by default). Each run folder is removed when its review ends.
- Summaries and reviews follow Claude Code's language setting, then the machine's locale.

## Languages

The panel, the desk, the badges and the settings follow the app's language: English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch and Français.

## Limitations

- Saved searches and GitHub notifications are not shown yet.
- Lists are at most 10 minutes old unless you refresh.
- Auto review starts one review at a time.
