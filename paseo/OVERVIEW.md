# Review Inbox

Review Inbox lets you review GitHub pull requests beside your agents in Paseo. Claude summarizes each one, and with auto review on it reviews each request for you and keeps the result as your pending review until you post it. Your own pull requests, by what each needs next, and the issues assigned to you or mentioning you sit in the same panel.

![The inbox panel beside an agent: review requests grouped by who was asked, one opened with its summary, why and impact, the auto review's findings and Post review](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/panel.png)

## What it does

| | |
| --- | --- |
| **Summaries** | Each review request gets a summary, why it was made and its impact with risks marked, written by Claude. Asked again, it says what changed since your last review. |
| **My work** | Your pull requests grouped by whose turn it is (yours, ready to merge, the reviewers', drafts), each leading with its next step. Then the issues assigned to you or mentioning you. |
| **Hand work to an agent** | Review with Claude, Address comments, Fix CI, Resolve conflict and your own buttons put a request into an agent's composer; a next step goes to an agent in that repository's folder. Nothing is sent until you send it, except by the agents you start one per pull request. |
| **Act on several at once** | All actions runs a request for every ready review request. Select, or a long press on a row, picks the rows you want, and a section on the desk picks all of its rows. Copy puts the picked rows' titles, authors, links and summaries on the clipboard. On the review desk you can also choose Per pull request: each one gets its own agent, in a new worktree with the pull request checked out, and all of them start at once. |
| **Auto review** | Off by default. Reviews the requests asked of you directly, one at a time, and saves its findings as a pending review that only you see until you post it. |
| **Run requests** | When reading alone cannot confirm a change, a read-only reviewer asks to run the checks it needs instead of guessing. The request waits under Permission requests atop To review with the pull request, its commit and author (marked Outside the team when they are). Grant continues that review with every tool for that commit; Deny continues it read-only. |
| **Review desk** | The inbox's own screen: sections, rows and the open row side by side, with a search box. On a phone it is the panel's list. |
| **Your workspaces** | A workspace on one of your pull requests shows a badge when reviews come in, and its agent gets Address these reviews. |
| **Browse and notices** | Saved GitHub searches and your notifications; a notice for each new request, review or mention; a count in the sidebar. |

![The review desk: sections on the left, the rows of To review in the middle, the open request on the right](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/desk.png)

![My work on the desk: my pull requests with their next step and checks, then the issues assigned to me or mentioning me](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/my-work.png)

![A workspace on a pull request with changes requested: the reviews above the composer and Address these reviews](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/workspace.png)

## How it works

1. Every 10 minutes, or when you press refresh, the plugin reads your lists, saved searches and notifications with the `gh` command on the daemon machine.
2. Claude Sonnet writes each review request's summary through the `claude` command on the same machine.
3. With auto review on, a Paseo background agent on Claude or Codex reviews a request once its last commit has settled, up to a daily limit. It reads the diff, the repository at that commit and the pull request's text and checks, follows a built-in review guide (your skills and instructions win over it), and never approves while one of its own findings is a blocker. A 👀 reaction of yours marks the pull request while it runs, so your other machines leave it alone.
4. Buttons only fill an agent's composer. Writes to GitHub happen only where the table under Data and permissions says.

## Setup

- GitHub CLI (`gh`) signed in on the machine that runs the Paseo daemon, with access to the repositories you review.
- Claude Code signed in on the same machine as the `claude` command, for summaries. Without it, rows show their titles only.
- Paseo 0.17.5 or later. Tested on macOS.

| Setting | Default |
| --- | --- |
| Search scope and review scope | Empty: GitHub search qualifiers such as `org:my-org`, `-label:wip` |
| Auto review | Off; reviews a day, the hours it may start in, wait after the last commit, time limit for a review, reviewer model, skills and your instructions are under it |
| Lens reviewers | Off; on, a pull request over 50 files or 2,000 changed lines also gets three reviewers beside the first, each looking for one kind of mistake (user-facing; security and permissions; edge cases and failure modes), and a second check runs over all their findings |
| What a finished review becomes | Left pending; or posted as a comment, or with its verdict |
| Tools for a review you start | Read only; or All tools |
| Direct GitHub actions | Off |
| Repository folders | Auto: the Paseo project whose git remote names the repository |
| Refresh | Every 10 minutes |

The settings screen opens with a Check section when a setting is holding reviews back, such as reviews stopping at the turn limit, with a button to change it. It also suggests updating a repository folder too stale for a review with All tools to borrow its packages from, with the command to run there and an Ask Claude button that puts the request into an agent's composer for you to send; the plugin never changes your folder itself.

![The settings: Check, Review inbox, Auto review, and Cards and agents](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/settings.png)

## Data and permissions

| What | Where it goes |
| --- | --- |
| Your lists, searches and notifications | Read from GitHub with your `gh` sign-in. |
| Writes to GitHub | Under your name, only: auto review's pending review (and, if you set it, its post as a comment, approval or change request); Post and Discard on a review row, each confirmed on the row; with Direct GitHub actions on, Approve, Ready for review, Update branch, Rerun failed CI and Assign me; Done and Unsubscribe on a notification; the 👀 reaction while a review runs. Nothing merges directly. |
| Summaries | Each pull request's repository, title, size, changed file paths and description go to Anthropic through Claude Code, billed to your Claude account, with no tools, settings, skills or MCP servers. |
| Your review style | With auto review on, once a week up to 60 of your own review comments (12,000 characters in all) go to Anthropic the same way. |
| Auto review | A folder with the diff, the pull request's text and comments, checks, failed CI logs (last 64 KB, up to 5 jobs), and the rule files and skills you listed goes to the provider of the reviewer's model, billed to you there. |
| Saved on the daemon machine | Lists, summaries, notes, snoozes, hidden rows and auto review state, in `plugin-data/review-inbox/` in the Paseo home (`~/.paseo`). Your card buttons are read from `actions.json` there; the plugin never writes it. |
| Your agents | Get four tools: two read and change the auto review settings as the settings screen would, and two list run requests and grant or deny them by pull request and commit. A grant is your own confirmation, so an agent uses it only when you ask or under a rule you set up; the plugin never grants by itself. |

**Read-only reviews.** A review that starts by itself is always read-only. On Claude, the agent gets only Read, Grep and Glob inside its folder, the plugin's own two tools, none of your settings files, hooks or plugins, and every other permission request is refused. On Codex it runs in a read-only sandbox with no network, no web search and no Paseo tools, though it can read other files and keeps the ChatGPT apps your Codex sign-in is connected to.

**A review you start.** Run auto review, Try again and Review again ask first, naming the pull request and its commit. With All tools chosen, only that review runs as an ordinary agent of yours with your own tools, settings, skills and MCP servers, so it can run tests and commands, and a pull request's text can try to steer them. It answers no permission requests, so it can do only what your settings already allow. Granting a run request gives that one review, for that commit, every tool in the same way. Before it starts, the plugin prepares the pull request's Python (uv) and Node (npm) dependencies inside the review's folder: from uv's cache, or a copy-on-write clone of your repository folder's `node_modules` when its lockfile matches, installing only what those lack.

## Languages

The panel, the desk and the settings come in English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch and Français. Summaries and reviews follow the Language setting.

## Limitations

- Lists are at most one refresh interval old unless you refresh.
- Auto review runs one review at a time.
- A workspace counts as working on a pull request only by the branch it has checked out.
