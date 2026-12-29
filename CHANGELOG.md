# Changelog

All notable changes to this mod. Versions follow `version` in `.claude-plugin/plugin.json`; installed copies update when it changes.

## 0.51.0 — 2026-12-29

### Added

- `autoReviewIcons` picks the coloured emoji an auto review carries before each severity and the verdict: `circles` (🔴 🟠 🟡 ⚪), the default and what it wrote until now, `squares` (🟥 🟧 🟨 ⬜), or `none`, which posts without.
- Paseo plugin 0.21.0: the same choice is Severity icons, under Advanced in the settings, and your agents can read and change it through the auto review settings tools, as `icons`.
- My work reads a blocker or major mark after a square as blocking, as it does after a circle, so auto reviews teammates post with squares still count.

## 0.50.3 — 2026-12-28

### Fixed

- Paseo plugin 0.20.4: Check no longer suggests updating a repository folder that is already up to date. Optional packages npm leaves out, such as those built for another operating system, counted as missing, so the suggestion stayed after its command was run and every review with All tools installed the packages again instead of borrowing them from your folder.
- Paseo plugin: for a stacked pull request, a repository folder now counts as behind only when its lockfile differs from that of every branch down the stack. Until now it was compared with the branch right below only, which pulling main cannot match. A suggestion already shown goes away after the next review with All tools of that repository.

## 0.50.2 — 2026-12-24

### Fixed

- Paseo plugin 0.20.3: with Model for new agents on Auto, a new agent now starts on the model and thinking level of the agent you last wrote to. Until now it always started on a provider's default model. Agents started by another agent do not count.
- Paseo plugin: on Auto, a new agent starts in Paseo's default permission mode, so agents started one per pull request do not all skip approvals because your latest agent does.

## 0.50.1 — 2026-12-24

### Fixed

- Paseo plugin 0.20.2: with Lens reviewers on, what a lens reviewer finds now reaches the review. Until now one that asked to run code failed, and its findings were dropped with it. A lens reviewer is no longer told it may ask, and one that asks anyway, or a reviewer whose request you denied that asks again, is told once to finish from what it read.
- Paseo plugin: a reviewer that is stopped or runs out of time stops working at once. Until now it could go on working, and using tokens, in the background.

## 0.50.0 — 2026-12-24

### Added

- Paseo plugin 0.20.1: All actions can start one agent per pull request. Choose Per pull request in its dialog, and each pull request gets its own agent in a new worktree with it checked out. Pressing Start agents starts them all right away, with nothing left in a prompt to send, and the inbox stays on screen. One that cannot start does not stop the others, and a notice says which and why.
- Paseo plugin: the choice is on the review desk, beside Per repository, and in a workspace's side panel, beside All to one agent. Those two stay the default on every press and work as before.

## 0.49.0 — 2026-12-24

### Added

- Paseo plugin 0.19.0: Auto review hours take days and minutes, with as many windows as you need, such as weekdays 09:30 to 18:00 and Saturday 10:00 to 12:00; or cron lines, where set minutes review whatever is waiting at that moment and minutes starting with `*` keep reviewing through those hours. The settings show the next three starts as you type. Hours you set before, such as `9-18`, keep working.
- Paseo plugin: a repository folder too stale for a review to borrow its packages from can be handed to Claude from the Check section. Ask Claude puts the request into an agent's prompt, and nothing runs until you send it; with two or more such folders, one button puts them all into one request.

### Changed

- Paseo plugin: the `hours` setting your agents read and change takes the same text, such as `mon-fri 09:30-18:00; sat 10:00-12:00` or `0 9,14 * * 1-5`.

## 0.48.0 — 2026-12-24

### Added

- Paseo plugin 0.18.0: Auto review hours, off by default, lets reviews start by themselves only between two hours of the day, on the clock of the computer Paseo runs on. Outside them a request waits and its card says when they open; a review already running goes on, and one you start from a card starts at once.
- Paseo plugin: Lens reviewers, off by default, gives a pull request over 50 files or 2,000 changed lines three more read-only reviewers, each looking for one kind of mistake: user-facing, security and permissions, and edge cases and failure modes. Duplicate findings are kept once, each finding a lens found names it, and a second check runs over them all. Such a review costs about four to five times the tokens.
- Paseo plugin: your agents can read and change both through the auto review settings tools, as `hours` and `lenses`.

## 0.47.2 — 2026-12-22

### Changed

- Paseo plugin 0.16.2: summaries run on the newest Sonnet your Claude Code knows, where they stayed on Sonnet 5.5. A new agent opened before the model list has loaded starts on it too.

## 0.47.1 — 2026-12-22

### Fixed

- Paseo plugin: the panel no longer fails with "Cannot read properties of null (reading 'replace')" while a workspace made outside any project has an open agent; such a workspace is worked on in its own folder.

## 0.47.0 — 2026-12-18

### Changed

- The Browse tab shows no number while no notification is unread, since its saved searches may still hold rows.
- README pictures show the drawer's three tabs; My PRs and My issues are one My work picture.
- The mod's marketplace description leads with Claude reviewing pull requests for you as your pending review.
- Paseo plugin: the listing's images and demo video show the current panel, with Chinese and Korean card and desk images, and its description leads with auto review.
- Paseo plugin: a narrow Explorer panel or phone keeps every toolbar button, dropping words instead; a tab's name shortens before its count.
- Paseo plugin: before the first fetch the list says what the inbox does; gh not installed or not signed in shows how to fix it, with `gh auth login` to copy, instead of promising a retry.
- Paseo plugin: an auto review's findings wrap instead of being cut, and auto review turns on and off with a switch.
- Paseo plugin: a review card has one main button. A finished review's posts and Discard are under Post review, and Note, Clear and Hide are under Actions.
- Paseo plugin: a request from today reads `today`; the desk hides sections with no rows; the language setting's automatic option is translated; the plugin's own setting buttons match Paseo's select; Chinese text uses one word for review and for pull request, with full-width punctuation.

## 0.46.0 — 2026-12-18

### Changed

- An auto review no longer approves while another reviewer's or bot's must-fix finding still holds in the code: it posts a comment that holds the approval, with a yellow heading (🟡), and does not restate that finding. Whether a finding is must-fix is read from what its label means on that reviewer's own scale, not from its number.
- On a re-request, an auto review follows each change since your last review to the callers, data and other paths it reaches before checking whether its earlier findings are closed.

## 0.45.0 — 2026-12-18

### Added

- Auto reviews show their severity in colour: the verdict is a heading with a red or green circle, each severity group and line comment opens with its own circle (🔴 blocker, 🟠 major, 🟡 minor, ⚪ nit), and a finding outside the diff links to its line at the reviewed commit.
- Paseo plugin: the time one auto review may take is a setting, Time limit (minutes): 30, 60, 90 or 120, 60 by default. It was fixed at 30 minutes.
- Paseo plugin: an auto review asks to run every check a change needs, and your own Paseo agents can list and decide those run requests. Reviews that start by themselves stay read-only.
- Paseo plugin: a review that runs with every tool gets its Python and Node test environment from local caches or your own repository folder instead of installing everything in its run folder. The settings' Check section suggests updating a repository folder too stale to borrow from.
- Paseo plugin: with several rows picked, Copy in the selection bar puts their titles, authors, links and summaries on the clipboard.

### Changed

- Auto reviews no longer report checks, missing approvals, other reviewers' findings or fixed earlier findings; the pull request page already shows them.
- The mod takes over a 👀 another machine left after 150 minutes, the Paseo plugin's limit for its default review time, instead of 60.
- Paseo plugin: every auto review runs in one shared Paseo project, and its workspace is archived when it ends.
- Paseo plugin: a read-only Claude review starts with about 19,000 tokens instead of 59,000, as it no longer carries the description of every Paseo tool.
- Paseo plugin: the listing page is a short overview with tables and screenshots, and describes picking several rows and the settings' Check section.
- My work reads a blocker or major mark after the severity's coloured circle as blocking, so coloured auto reviews from teammates still count.

## 0.44.0 — 2026-12-16

### Added

- Paseo plugin: in the side panel and on a phone, Select in the toolbar or a long press on a row starts picking rows. Open rows fold, each row and group header shows a round tick, and a group's tick picks all its rows at once. A bar over the list's foot counts the picked rows from the first one and runs All actions' menu on the review requests among them; Done ends picking. Cmd or Ctrl and a press, or Shift and a press for a range, pick without Select.
- Paseo plugin: on the full-screen desk, a section on the left picks all its rows and brings its header to the top of the list. Cmd or Ctrl and a press, Shift and a press, or a drag across rows picks several rows, and the same bar runs All actions' menu on just those.
- Paseo plugin: the settings screen opens with a Check section that suggests a setting to change when the inbox has seen it hold reviews back: reviews stopped at the turn limit, requests waiting on the daily limit, or repositories whose folder was not found. The panel's gear carries a dot while a suggestion waits.

### Changed

- Paseo plugin: Review with Claude asks for the skills of its own setting, Review with Claude skills (`reviewSkill`, as the mod names it), instead of the skills auto reviews load. Empty, it asks for a plain review.
- Paseo plugin: on the inbox's own screen, Review with Claude opens a new agent in each pull request's repository folder instead of the home folder. The All actions confirm shows where each group goes, lets you change the folder for that press, can copy the requests instead, and lists each pull request on one line.
- Paseo plugin: an auto review held to reading is told which of your repositories it can ask for files from (those your inbox has cards from and those Repository folders names), and asks for them before it writes that it could not check something.
- Paseo plugin: Grant all and Deny all are buttons under the permission requests, instead of a menu the next group drew over.

### Fixed

- Paseo plugin: an auto review no longer raises a permission request in Paseo to submit its review or to ask for more data. Its own two tools are allowed from the start.

## 0.43.0 — 2026-12-09

### Added

- `autoReviewEffort` sets the thinking effort the auto reviewer runs at: `default`, `low`, `medium`, `high` or `max`. `default` leaves it at the model's own effort, as before. If Claude Code refuses the setting, the review still starts at the model's own effort.

### Changed

- The auto review settings list that "Set up with Claude" reads now starts with a line counting the inbox's review requests: waiting, asked of you directly or of your teams, the large ones, and those asked in the last 7 days. Its recommendations can now take the inbox into account.

## 0.42.0 — 2026-12-08

### Changed

- Auto review starts from a default review guide: what to look at, how findings are graded and when to request changes. The skills in `autoReviewSkills` win over it where they differ, and `autoReviewInstructions` wins over both. A review is still never approved over a blocker of its own; whether a major finding calls for changes is now the guide's to say, so a skill or your instructions can change it.

## 0.41.0 — 2026-12-07

### Changed

- In a Claude Code session that Paseo opened, the mod no longer offers its `auto_review_settings` and `set_auto_review_setting` tools. The Paseo plugin gives that agent its own two, which change the settings Paseo's auto review reads; the mod's would have changed `/config`, which Paseo never reads. Everywhere else they work as before.

### Fixed

- Review request cards show their labels and comment count under `Labels and comments`. The fetch asked GitHub for both and then dropped them.

## 0.40.1 — 2026-12-07

### Fixed

- In the desktop app and VS Code on Claude Code before 2.1.337 the review inbox drew again. 0.40.0 drew nothing there, as those versions refuse a button that holds a layout. A card now opens with a press on its title, and a list folds with a press on its name.

## 0.40.0 — 2026-12-07

### Changed

- In the desktop app and VS Code each list is a framed group and each card a row of its repository, state and title, as in the Paseo panel. A press on the row opens the rest of the card, one card at a time. The terminal draws as before.
- The number beside the My work tab counts your open PRs only. Issues assigned to you or mentioning you no longer add to it, and the Paseo panel no longer counts the issues that reference your work, so both show the same number.

## 0.39.2 — 2026-12-04

### Fixed

- On Claude Code 2.1.334, where each plugin draws its own row of the band above the prompt, another plugin's band, such as a plan band, shows above the review band again instead of under it.

## 0.39.1 — 2026-12-04

### Fixed

- `set_auto_review_setting` no longer fails for every setting in a session that `claude -p`, an app or the SDK started, where `/config` lists no plugin rows. There it saves the value with `claude plugin configure`, and the value applies once Claude Code restarts.

## 0.39.0 — 2026-12-04

### Added

- `▸ Display`, left of `⇅`, picks what cards show: `Simple` hides the summary, why and impact, labels and comments, CI and threads, and author and size; `Full` shows them all; one button per part turns it on or off. The name, the next step and the buttons always stay. The choice is kept on this computer for every session, terminal and desktop alike. Paseo plugin: the sliders icon at the top of the panel picks the same, without labels and comments, and keeps it in the plugin's settings.

### Changed

- A PR card's fact line counts approvals instead of naming each reviewer. In the drawer, the card's `▸ Actions` lists each reviewer with where they stand; in the Paseo plugin, the open row already does.

## 0.38.0 — 2026-12-04

### Added

- `defaultSearch` puts its text into the drawer's search field each time the drawer opens, so it opens on those results with `All actions (N)` over the review requests. Empty the field to see the tabs until the next open. The Claude mobile app has no search field, so there it is left out.

## 0.37.0 — 2026-12-04

### Added

- My PRs are grouped by whose turn it is: my turn, ready to merge, the reviewers' turn, drafts. Each card leads with its one next step and shows its facts separately: approvals counted, each reviewer (approved, asked again, an open finding, fixed but not asked again), open threads, CI, and a conflict or a branch behind. In the Paseo plugin an opened card also lists each reviewer and the merge rule's conditions, met or not.
- The merge rule is written down in `docs/merge-rule.md`, with shared cases in `docs/merge-rule-cases.json` that another tool merging by the same rule can test itself against.
- `mergeApprover` and `mergeDoorLabel` (Paseo: Merge approver and Door line label) make a PR whose door line says one-way wait for one approver. Both empty, any one approval is enough.
- `reviewScope` (Paseo: To review scope) narrows To review alone with GitHub search qualifiers, such as `-label:wip`, leaving My PRs and issues as they are.
- Search results are drawn as the tabs' cards, with their buttons, and a To review search has an `All actions` over the cards it found.

### Changed

- A person's P0-P2 or change request holds the PR until that person approves again, resolved thread or not. Fixed but not asked again is my turn to ask; asked again is their turn, and an approval they gave before waits for their new review.
- Only an approving review approves; a comment saying it approves does not.
- CI is read check by check: a run a newer run of the same check replaced does not fail the PR, and a check that also fails on another of my PRs into the same base reads as a known base failure that does not hold the merge.
- Toasts, hiding, the band and the Paseo workspace badge follow the next step: a PR is announced when it becomes my turn with a new step, comes back from hiding when its step changes, and the band counts `My PRs · my turn`. `Ready to merge` is announced when the PR can merge now.
- My PRs read 15 a page instead of 25, since each now carries its checks and threads.

## 0.36.2 — 2026-12-04

### Fixed

- My PRs no longer read as changes requested for a review that says it found no P1 issue. A P0-P2 mark in a review body counts only when nothing but symbols, emoji or spaces comes before it on its line.
- A review body that lists findings it also posted as threads stops asking for changes once every one of those threads is resolved, instead of standing until that reviewer reviews again.

## 0.36.1 — 2026-12-03

### Fixed

- Auto review counts only its own findings toward the verdict. Other reviewers' open findings and failing or running checks are stated on the summary's second line as facts, and a review no longer says what its verdict would become if something turned out true. A rule the reviewer cannot read becomes a question that does not block, and the review approves.
- An auto review answer whose verdict does not follow from its own findings, or whose verdict line counts more or fewer findings than it has, is read as no answer and tried once more.
- In a stack of PRs, a cause shared across the stack is raised once, on the lowest PR, and linked from the ones above.
- My PRs read as changes requested when a review without P marks carries auto review's own blocker or major marks, until the thread is resolved or that reviewer reviews again.
- Paseo plugin: before the reviewer starts, its folder holds the PR state, the changed files and the rule documents at the head, and the stack around the PR, so it no longer stalls on permission requests nobody can answer. It may read that folder and run read-only `gh`, `rg` and `jq`; anything else is refused. It answers through a checked tool, and a failed answer is recorded on the job before the retry.

## 0.36.0 — 2026-12-02

### Added

- A PR re-requested on the very commit you last reviewed now says so on its card: `re-requested · no new commits since my review (<commit>)`. The card also counts the thread replies others left since your review, which is usually why the author asked again.
- `unchangedRerequests` sets what such a request does. `show` (the default) lists and counts it like any request. `quiet` lists it after the others and leaves it out of the band count and the new-request toast. `hide` puts it away until a new commit. Under `quiet` and `hide`, the next commit is announced like a new request. The Paseo plugin has the same choice in its settings.

### Fixed

- Replying in a review thread no longer counts as reviewing. GitHub files each lone reply as a review on the head of that moment, so a commit you only answered on read as reviewed: the card lost its "Since my last review" summary and auto review skipped that commit. Your last review is now the last one that was more than thread replies.

## 0.35.2 — 2026-12-02

### Fixed

- My PRs follow what reviewers said, not only GitHub's review decision. On a branch that needs no approval, where GitHub gives no decision, each reviewer's latest verdict decides: an approval shows **Approved** and a change request **Changes requested**. A reviewer you asked to look again after they approved counts as waiting until they review, as on the PR page.
- A review thread nobody resolved whose first line marks it P0, P1 or P2, as review bots such as Codex post their must-fix findings, shows the PR as **Changes requested**. Resolved threads and P3 do not.
- An auto review no longer starts on a commit the PR has already left. The head is read on GitHub first; when it moved, the job waits for the new head, uncounted against the daily limit.

## 0.35.1 — 2026-12-01

### Fixed

- An auto review set to post itself (`autoReviewPost` `comment` or `verdict`) no longer stays pending for good when the PR got new commits while it ran. Once the new commits settle, the pending review it left on the older commit is deleted and the new head is reviewed and posted. A pending review you wrote yourself, or one left under the `pending` setting, still stays where it is with `Review again` on its card.

## 0.35.0 — 2026-11-30

### Added

- Review Inbox is also a Paseo plugin, listed at https://paseo.sh/plugins/summerriversound/review-inbox. It reads the same lists, summaries and auto reviews on the Paseo daemon and shows them in a panel, on its own screen and as a sidebar count.
- Inside a Claude session that the Paseo plugin opened, the mod rests: it does not fetch from GitHub or run auto reviews, and shows the lists another session fetched, so the work is not done twice.

### Changed

- An auto review that failed because its session was stopped now says what to do (send one input to that session, then try again) instead of Claude Code's English message.

## 0.34.4 — 2026-11-25

### Fixed

- The drawer no longer jumps while you pick cards. Once a card is `Added`, lists fetched meanwhile wait, so new or finished requests do not move the cards you are scrolling through; they show, with their toasts, when the drawer's close fills the prompt or the drawer opens again.

## 0.34.3 — 2026-11-24

### Fixed

- An auto review set to post itself (`autoReviewPost` `comment` or `verdict`) no longer posts when the PR got new commits while it ran. It stays your pending review on the commit it read, and its card offers `Review again` or `Discard`, as a card's own post button already did.

## 0.34.2 — 2026-11-24

### Fixed

- While an auto review runs, only the session that runs it turns the spinner on the band, and it turns once a second instead of ten times a second. The other open sessions show the line still and redraw its minutes once a minute, instead of each redrawing ten times a second and using CPU while idle.

## 0.34.1 — 2026-11-18

### Changed

- The sort choices fold into one button at the right of the tabs. It shows the order in use behind `⇅`; a press opens the others under it, and choosing one closes them.
- The line beside the `Auto review` button now reads `Runs in this session` or `Runs in another session (folder: name)`, without the `Auto review` prefix. A running review's line names the other session the same way, `in another session (folder: name)`, so the name in brackets reads as that session's folder.

## 0.34.0 — 2026-11-18

### Added

- `Sort` buttons under the tabs reorder the cards of every list within each category: `Default order`, `Recently updated`, `Smallest first` or `Repository · author`. The categories stay as they are. `Smallest first` is offered on review requests only, the one list whose cards have a size. Cards equal under the chosen order keep the list's own order, and `All actions` adds the cards in the order shown.

### Changed

- `N hidden · show all` sits at the bottom of its list instead of the top, where it read as part of the cards still to do.

## 0.33.0 — 2026-11-18

### Added

- `▸ All actions`, above the cards of the Review tab, opens `Review with Claude` and the review buttons under `▸ Actions` for every waiting PR at once, so you need not press each card. A press adds the cards in the order shown and skips the ones already added. Drafts are left out.
- Every session shows which one runs auto review. A running review's line, on the band and on its card, ends with `in this session` or `in another session (folder)`. When a review session is named, the line beside the `Auto review` button reads `Auto reviews start in this session` or names the other session's folder. A review run by another machine, or by a session still on an older release, has no such ending.

### Changed

- The request `Review with Claude` puts into your prompt is now the request and the PR's link only. The lines for what to check, what changed since your last review and your usual review style are gone: how to review is yours to say, with `reviewSkill` or your own buttons. A PR with your pending review is still refined as before.
- Your review style is learned only while auto review is on, as auto review is now the only thing that uses it. With auto review off, your review comments are no longer read or sent to Claude once a week.

## 0.32.1 — 2026-11-13

### Fixed

- Changing an auto review setting from the drawer works again when another plugin named review-inbox is also on, such as an older copy from another marketplace. Claude Code then names the settings rows with the marketplace, so the change failed with `no /config row with key review-inbox.autoReviewModel`; the mod now looks up its own row first.

## 0.32.0 — 2026-11-13

### Added

- `reviewSkill` names a skill for `Review with Claude` to review with, such as your own review playbook. Each request then asks Claude to review the PR with that skill. A PR with your pending review is still refined as before.

## 0.31.0 — 2026-11-11

### Changed

- An auto review's body lists every finding by its conclusion under its severity, right below the verdict, so the whole review reads from the body. A finding on a code line shows its conclusion there and its reason on the line; one outside the diff shows its place and reason in the list. The summary after the verdict is at most one sentence, for what no finding says, and no longer explains why things are fine.
- The auto reviewer leaves out what is not the pull request's to fix: merge conflicts with the base branch, problems that predate the change unless it breaks what it promises, work the description defers, and what another reviewer or bot already raised on the same line. Another reviewer's open blocker still counts toward the verdict.
- On a re-request the auto reviewer first checks whether each finding of your last review is closed. It also holds the change to the rules the repository writes down, such as AGENTS.md, CLAUDE.md or CONTRIBUTING, and checks that a new check or guard is not skipped by other paths.

## 0.30.1 — 2026-11-09

### Fixed

- In the desktop app the drawer's buttons respond again when you have many cards. The app does not draw a drawing of 2,000 elements or more, so it kept an older one whose buttons did nothing. Off the terminal a list that does not fit now shows which cards are on screen, such as `1–60 of 84`, with `Next` and `Back to the start`, and a list past the room says to fold a list above. The terminal draws every card as before.
- In the desktop app the auto review spinner turns inside a picture, and while a review runs the band is drawn again once a minute instead of ten times a second. Those redraws also dropped presses in the drawer. With `motion` off, the minutes on the auto review line now go up in the terminal too.

## 0.30.0 — 2026-11-06

### Changed

- The drawer has three tabs instead of five, as buttons on one line in the desktop app and the terminal alike: To review; My work, with your PRs and then the issues assigned to you or mentioning you; and Browse, with your saved searches and then your notifications. Each list inside a tab sits under its name and count. The View menu and the terminal's two rows of buttons are gone.
- The tabs take no number keys, since other plugins' buttons already use them.
- `N hidden · show all` sits at the top of each list and brings back only that list's cards.
- An empty line now separates the auto review switch, and its settings when open, from the groups below.

## 0.29.1 — 2026-11-06

### Fixed

- In the terminal the drawer's tabs are buttons again, on two lines: To review, My PRs and Assigned & mentioned, then Saved searches and Notifications. The terminal's View menu opened on a click, but a click on an option picked nothing and left the list open. The buttons take clicks and the number keys 1 to 5. The desktop app keeps the View menu.

## 0.29.0 — 2026-11-06

### Changed

- The drawer's tabs are one View menu, such as `View: To review 0 ▾`, that takes a single line however narrow the drawer is. Each tab keeps its count in the menu, the lists to act on first. Before, a narrow drawer wrapped the tab buttons onto three lines. Number keys 1 to 5 no longer switch tabs, since a menu takes no hotkey; a surface that draws no menu keeps the buttons and their keys.
- The search field drops its label, which repeated the Search button beside it.

## 0.28.2 — 2026-11-05

### Changed

- The band leaves out issues assigned to you or mentioning you, and the `oldest waiting N days` text, so the line fits. Those issues stay in the drawer's tab, and the band's colour still shows how long the oldest review request has waited.

## 0.28.1 — 2026-11-05

### Changed

- What other plugins draw above the prompt now goes above the review band, so a plan band (plan-flow) stays on top in the terminal and the desktop app.

## 0.28.0 — 2026-11-04

### Added

- While an auto review waits or runs, a second line under the band shows its PR and where it stands, in the same words as its card, and how many more are waiting. Before, only posted reviews showed on the band, and you had to open the drawer to see whether one was running. A spinner turns at the start of the line while the review runs, and stops when `motion` is `off` or Claude Code's reduced motion setting is on. On a narrow terminal the repository name is cut first.

## 0.27.2 — 2026-10-30

### Fixed

- In a narrow drawer on the desktop, cards and list rows stay inside the drawer. A long title or repository name ends with an ellipsis, the date and labels at the top right stay visible (moving under the repository when they do not fit beside it), buttons stay inside, and summaries wrap. Before, one long title pushed the whole card past the right edge.

## 0.27.1 — 2026-10-30

### Changed

- Each auto review setting under `Settings ▸` says in one line what it does and what each choice means.

### Fixed

- Group search results, search results and finished auto reviews keep the author and date (or the verdict) on the repository's line and the title on the line under it, so the author and date no longer wrap over two lines; a long name or title is cut with an ellipsis.

## 0.27.0 — 2026-10-30

### Added

- `autoReviewTools` gives the auto reviewer every tool of your session when set to `all`, under that session's permissions, so it can run tests, read the PR on GitHub and open other repositories, and checks for itself before asking the author. `read` (the default) keeps the read-only tools as before. A command your session would ask before running may not run while the review works in the background.
- The auto reviewer gets the PR's description, comments, reviews, line comments and checks as files in its run folder, the risks the card's summary flagged, and your folders of the same owner's other repositories from `repoPaths`. This works with the read-only tools too. The second reviewer that checks findings gets the same.
- `Settings ▸` beside the `Auto review` button opens every auto review setting under it, as a picker or a text field; a change applies at once, as one in `/config` does. The first time the button turns auto review on, they open by themselves.
- Two tools Claude can call, one listing the auto review settings with their values now and one changing a setting. It refuses a setting or value the list does not have.

### Changed

- `Set up with Claude` and `/review-inbox auto-review-config` put one line into the prompt instead of the whole settings list; Claude reads the settings with the new tools.

## 0.26.0 — 2026-10-29

### Added

- `autoReviewMaxTurns` sets how many turns the reviewer may take before it must answer: `40` (the default, as before), `60`, `80` or `120`. A large PR can need more.

### Changed

- A review that runs out of turns before it answers fails at once, and its card says it used all its turns and names the setting that allows more. Before, it was tried again with the same limit and the card only said the answer could not be read.

## 0.25.0 — 2026-10-28

### Changed

- An auto review reads like a hand-written one: the verdict alone and in bold on the summary's first line, and each finding its severity and conclusion on a bold first line with the reason below. Findings outside the diff sit under a heading per severity.
- A blocker is always closed in its pull request; what can follow after merging is minor. The summary's verdict counts only the severities that call for it, so a request for a decision no longer reads "0 blockers".
- The weekly style learning leaves out how long comments run, as it already left out greetings and layout. The current description is learned again.

### Fixed

- The review card shows each finding's conclusion line only, instead of the whole finding.

## 0.24.0 — 2026-10-28

### Changed

- Auto review comments stay at the level a human reviewer discusses: a finding says what goes wrong and what must be decided or hold, and leaves how the code works inside and how to fix it to the author. A comment on a line names no file or line, since it already sits on that code.
- The summary opens with the verdict and no greeting, and mentions what the change does well only when something stands out.
- The weekly style learning leaves out auto reviews posted under your name, so it learns only from what you wrote yourself. The current description is learned again without them.

### Added

- `autoReviewSeverityNames` names the four severities on a review, blocker to nit, such as `Blocker, Decision needed, Follow-up, nit`. The summary counts findings by the same names.

## 0.23.1 — 2026-10-28

### Fixed

- Auto review no longer fails to start on a PR whose repository has a long or dotted name: the reviewer's name kept the repository name whole and could pass Claude Code's limit of 64 letters, digits, `_` and `-`. A long repository name is now cut, with the PR number and head commit kept.

## 0.23.0 — 2026-10-28

### Changed

- The auto reviewer gets the mod's own rules for reviewing and writing, whatever skills and instructions are set: every finding is checked against the code again, findings are graded by what merging would cost, the verdict opens the summary, each finding is a short paragraph that gives the direction rather than new code, and nothing is said about how it was checked. The second reviewer also rewrites what breaks these rules.
- A review approves when nothing blocks merging, minor and nit findings included. With `autoReviewPost` at `verdict`, such a review is now posted as an approval.
- `autoReviewInstructions` wins over the built-in rules, and the learned review style is used for tone only.

## 0.22.0 — 2026-10-28

### Changed

- The `Auto review done` group holds the auto reviews posted for you (`autoReviewPost` at `comment` or `verdict`), with their verdict, so one is not missed once its PR leaves the To review tab. They stay until `Check all` clears the group, and the band's auto-reviewed count is the same number. A review still waiting to be posted stays in its request group, with its post and discard buttons. Reviews posted before this release do not show in the group.

## 0.21.0 — 2026-10-28

### Changed

- A posted auto review names each severity in the mod's language, as the card does (`블로커`, `메이저`, `마이너`, `nit` in Korean), instead of always in English.
- Findings that go into the review body because they are outside the diff are grouped under their severity, most severe first, and each one's file and line come after its text instead of before it.

## 0.20.0 — 2026-10-28

### Added

- Auto reviews run in the session where the `Auto review` switch was turned on, and the warning before it says so. `/review-inbox auto-review-here` moves them to the current session, and `/review-inbox auto-review-anywhere` lets any session start them. While the review session is closed, queued PRs wait and their cards say so.

## 0.19.0 — 2026-10-28

### Changed

- The auto review wait counts from the time of the PR's latest commit, so a PR whose last commit is older than `autoReviewSettleMinutes` starts as soon as it is seen. Without a readable commit time it counts from when the inbox first saw the head, as before. The shared inbox file holds the commit time, so sessions still on an older release keep to their own file.

## 0.18.0 — 2026-10-28

### Added

- `autoReviewSettleMinutes`, `30` by default: how long a PR's head commit must stay unchanged before auto review starts on it. It takes 0, 10, 30, 60 or 120; `0` starts as soon as the head is seen, and an unreadable value keeps 30.

## 0.17.1 — 2026-10-28

### Fixed

- Once pressed, the `Auto review` switch alone turns auto review on and off; `autoReview` is only where it starts. A later change in the settings no longer wins over the switch, and the setup request leaves `autoReview` out.

## 0.17.0 — 2026-10-28

### Added

- `autoReviewVerify`, `off` by default: with it `on`, a second reviewer checks each finding of an auto review's draft against the code before it is stored, dropping what does not hold and lowering what is overstated, then sets the verdict again. A draft with no findings skips the check; one with findings costs about twice the tokens, and the card shows both runs' tokens together.

## 0.16.0 — 2026-10-28

### Added

- `autoReviewInstructions`: your own words to the auto reviewer, such as what to check first or how to word comments.
- `autoReviewPost`: what a finished auto review becomes. `pending` (the default) keeps it as your pending review; `comment` posts it as a comment; `verdict` posts it with the verdict it suggests, approve and request changes included. A post GitHub refuses stays pending on the card.
- A setup request for auto review: the first time the `Auto review` button turns it on, and whenever you run `/review-inbox auto-review-config`, the prompt gets each auto review setting with what it does, what it takes, its default and its value now, for Claude to go through with you.
- An `Auto review done` group right below the `Auto review` button gathers the cards with a stored auto review; `Check all` on its row sends them back to their request groups.

### Fixed

- The auto reviewer finds the PR's diff wherever it starts: its task names the run folder's files by full path. A reviewer that still cannot read the diff fails the run instead of storing a review that says so.

## 0.15.3 — 2026-10-27

### Changed

- The warning before the `Auto review` switch turns auto review on is two lines: that each PR it reviews runs a subagent that uses more tokens, and that the details are set in `/config`.

## 0.15.2 — 2026-10-27

### Changed

- The `Auto review` switch atop the To review tab asks before it turns auto review on: what it costs, the daily limit, that your 👀 is visible to the PR's author, and whether large PRs and requests already waiting are included. Turning it off needs no asking.
- The toast when auto review turns on or off only says so.

## 0.15.1 — 2026-10-27

### Added

- An `Auto review` button atop the To review tab turns auto review on or off for all your sessions. A later change to `autoReview` in `/config` wins over it.
- `autoReviewLarge` and `autoReviewBacklog`, both `on` by default. Set either to `off` to leave PRs over 50 files or 2,000 changed lines, or requests made before auto review was on, to you.

### Changed

- PRs over the size limits and requests from before auto review was on are now reviewed too, within `autoReviewDaily`. Drafts and PRs opened by bots are still skipped.
- The `Run auto review` button is gone from cards; `Try again` and `Review again` stay.

## 0.15.0 — 2026-10-27

### Added

- Auto review, off by default (`autoReview`). A PR that asks for your review directly is reviewed in the background by a read-only subagent, one at a time, once its head commit has been still for 30 minutes, and the result is kept on GitHub as your pending review. The card shows the suggested verdict, the findings by severity and what the review cost. **It uses noticeably more tokens**: each review reads the diff and the code with your CLAUDE.md, hooks and the skills you list. While a review runs, your 👀 on the PR keeps your other machines from reviewing it too; one an hour old, left by a machine that stopped, is taken over.
- `Post as comment`, `Post and approve` and `Post and request changes` submit that pending review after a confirm on the card, `Discard` deletes it, `Open on GitHub` opens it for editing, and `Refine in session` asks Claude to work on it with you. The review reaches the author only when you press one.
- `autoReviewModel` (`sonnet` or `opus`), `autoReviewDaily` (reviews started a day, default 5, or `unlimited`) and `autoReviewSkills` (skills loaded into the reviewer). Requests made before you turned it on, and PRs over 50 files or 2,000 lines, wait for `Run auto review`.
- A review stops when the PR gets a new commit, is closed or merged, or stops asking for you. A rebase that changes no content moves your pending review to the new commit with no model call; other new commits leave it in place and the card offers `Review again`.

### Changed

- The shared inbox file moves to format 3, as cards now record whether a bot opened the PR. Sessions on 0.14 and earlier keep their own file until they update.

## 0.14.2 — 2026-10-27

### Fixed

- The review-style line in review requests no longer tells Claude to open with praise. The weekly description leaves out greetings, thanks, praise and how comments are laid out, and a style learned under the older description is learned again on the next refresh, with no style line until then.

## 0.14.1 — 2026-10-26

### Fixed

- A plugin that draws above the prompt beneath this one, such as next-steps' suggested prompts, shows again while the band has a count; the band takes its own row above it.

## 0.14.0 — 2026-10-26

### Changed

- A refresh fills the drawer list by list as GitHub answers, instead of all at once when the last search is back. The review-request search runs alongside the others, and references are read 100 at a time, which halved their time on a busy account.
- A refresh that fails partway keeps the lists it did get, beside the error.

## 0.13.0 — 2026-10-26

### Added

- `Reload them all` beside the older-session warning makes every other session on an older release run `/reload-plugins` by itself, once it is idle; its other plugins reload with it. Only sessions on 0.13.0 or later can answer, so older ones still need `/reload-plugins` typed there once.

## 0.12.1 — 2026-10-23

### Changed

- Tab names no longer start with their key number, so the only number on a tab is its count. The keys 1 to 5 still switch tabs, counting from the left.

## 0.12.0 — 2026-10-23

### Added

- Finished GitHub Actions runs you started show in the Notifications tab as `CI run`, linked to the repository's Actions page. GitHub sends them only while Actions notifications are on for GitHub, under Notifications → System → Actions in your GitHub settings.
- The drawer names other live sessions still on an older release, such as `2 sessions on an older version (my-app): run /reload-plugins there`.
- Number keys 1 to 5 switch tabs while the drawer has focus; each tab's name starts with its key, and a divider separates the lists to act on from the ones to browse.

### Changed

- Tabs are named for what they hold: My issues is now Assigned & mentioned, Searches is Saved searches, and Activity is Notifications. Saved searches shows no count, and Notifications counts only the unread.
- Notifications are grouped into a section per reason (Comment, State changed, CI run and so on), each foldable.
- `Review` is now `Review with Claude`, and a card's `▸ More` menu is `▸ Actions`.
- Sessions on an older release no longer share the inbox file with newer ones, so their errors (such as `data.search.pageInfo.hasNextPage` from 0.8) no longer show in up-to-date sessions. The first open after updating fetches the lists and review summaries again.

## 0.11.1 — 2026-10-23

### Fixed

- In a narrow drawer, a card's top and bottom rows no longer break mid-word. When both sides do not fit, the right-hand part (age and request type, or `▸ More` and `Review`) moves to its own line in one piece.
- In a narrow drawer, tabs that do not fit move to the next line instead of being cut off.

## 0.11.0 — 2026-10-23

### Added

- One toast when a session opens that sums up what changed while no session was open, such as `While you were away · CI failing 2 · New review on my PR 1`. Before, a new session announced nothing.
- `/review-inbox buttons` shows where `actions.json` is, what it holds and each entry left out with its reason. `/review-inbox add-button` and `/review-inbox add-search` put a request into your prompt for Claude to write one with you.

### Changed

- `Note` and `Hide` moved into each card's `▸ More` row, so a card shows only its main button.
- The `▸ Edit buttons` line at the bottom of the drawer is gone. The drawer shows warnings there only when `actions.json` has an entry left out or too many buttons.

## 0.10.0 — 2026-10-23

### Added

- Direct GitHub actions, off unless the new `directActions` option is `on`. `Approve`, `Ready for review` and `Update branch` (shown only when the base branch has moved ahead) ask on the card first, naming what will be sent and as whom, and are not sent if the PR got new commits since you looked. `Rerun failed CI` and `Assign me` go at once, `Assign me` with an Undo.
- A `Merge` button on your approved PR with no checks running. It adds a request to your prompt to check the repository's merge methods and run `gh pr merge`; nothing merges until you send it.

## 0.9.0 — 2026-10-23

### Added

- A Searches tab: named GitHub searches, each a section with its total and its 20 newest matches. Three are built in, as in GitHub's pull request inbox (open PRs that involve you, PRs you reviewed that are still open, your open issues); add your own under `groups` in `actions.json`, and count one in the band with `countInBand`.
- An Activity tab: the GitHub notifications no other tab covers, such as comments, state changes, team mentions and security alerts. `Done` and `Unsubscribe` act on GitHub after a 10-second Undo.
- A `●` before a card updated since you last closed the drawer.
- My PRs shows `In merge queue` for a PR in a merge queue, after approved; the band does not count it.

## 0.8.2 — 2026-10-23

### Fixed

- Every GitHub search reads its results 25 at a time, up to the same limits as before 0.8.1 (100 per list, past it `100+`), and a page GitHub times out on is asked again at half the size. My PRs no longer stops at 30.

## 0.8.1 — 2026-10-23

### Fixed

- On an account with many open PRs, every sync failed with `invalid character '<'`: the tab searches together outran GitHub's time limit. Each search now goes out on its own, My PRs reads 30 at a time, and a GitHub timeout says to narrow the `scope` setting.

## 0.8.0 — 2026-10-23

### Added

- Cards from the session's repository (`GH_REPO`, else the folder's GitHub remotes) come first in every group, tagged `this repo`. When the tabs mix repositories, `This repo N` and `All N` above the tabs narrow them to it or show everything; the band still counts everything.
- Each card shows up to two labels and how many more, its comment count and, for a PR, `→ base` when it targets a branch other than the default.
- Your PR turning approved with no CI running toasts `Ready to merge` once.
- A band count that goes down shows in green for a moment. With nothing needing you, the drawer says `✓ Nothing needs you` above the tabs.
- `▸ More` on a card opens a row of buttons that hand it to Claude with a ready-made request: `Summarize risks`, `Explain this diff` and `Draft approval comment` on review requests, `Draft reply to reviewer` and `Investigate CI failure` on your PRs. Add your own, or replace and hide the built-ins, in `actions.json` in the cache folder, with gh-dash style `{{.Name}}` templates. `▸ Edit buttons` shows the file's path and every entry left out with its reason, and `Add button` asks Claude to write one with you.
- New options: `refreshMinutes` (5 to 60, default 10), `repoPaths` (`owner/repo=path` or `owner/*=path/*`, which wins over the folders the mod remembers) and `motion` (`auto` or `off`; `auto` also follows Claude Code's `prefersReducedMotion`).

## 0.7.1 — 2026-10-23

### Fixed

- Refreshes work again. Since 0.6.1 every refresh failed, so the drawer showed an error and kept its last lists: the To review search did not ask GitHub whether a next page exists, which the refresh reads to show `100+`.

## 0.7.0 — 2026-10-23

### Added

- A PR stuck on you gets a button for its next step: `Address comments`, `Fix CI` or `Resolve conflict`. An issue assigned to you gets `Work on this`. Like `Review`, the button adds the card; closing the drawer puts a request in the prompt that names the step, the `gh` commands that read the comments or failing logs, and the folder to work in, in a new worktree that leaves that folder's branch alone.
- The card shows that folder: `this folder` when the session holds a clone of the repository, the main folder of the last session that ran in it, or `no local clone`, in which case Claude asks where the clone is or offers `gh repo clone` and waits for your yes.
- Every 30 seconds each session also runs `git rev-parse --path-format=absolute --git-common-dir` and records its repositories' main folder in `repos.json` in the cache folder, written only when a folder changes.

## 0.6.1 — 2026-10-22

### Fixed

- My issues no longer stop at 50: assigned and mentioning issues are read 100 at a time, as To review and My PRs already were. When a tab has more than one page, its count in the band and the tab title reads `100+`, or `N+` once hidden and snoozed cards are left out.

## 0.6.0 — 2026-10-20

### Added

- Cards one of your sessions is working on gather under `In progress in a session` at the top of To review and My PRs, with the session's folder name or `this session`. My PR counts when a session's folder is checked out on its branch; any card counts once a prompt in that session links to it, as `Review` does. A session that closes, or stays silent for 10 minutes, lets its cards go back.
- Every 30 seconds each session runs `git branch --show-current` and `git remote -v` in its folder and writes the result to `sessions.json` in the cache folder.

## 0.5.0 — 2026-10-20

### Added

- `Note` on every card writes one line above its title, such as what you checked or what you agreed to do and when. `Clear` removes it.
- `Snooze until tomorrow` and `Snooze until next week` hide a card until 9 a.m. the next day or the next Monday. It comes back sooner on the same news that ends a hide, and a toast shows its note when it does. `N hidden · show all` also ends the current tab's snoozes.
- A search field above the tabs finds cards in every tab, hidden and snoozed ones included, by repository, number, title, author, summary, note and the first 2,000 characters of the description. The Claude mobile app has no text field, so search and `Note` are left out there; notes still show.

## 0.4.0 — 2026-10-20

### Added

- `Hide` on My PRs and My issues. A hidden PR shows again when it turns to another state or someone reviews it after the hide; your own push alone does not bring it back. A hidden issue shows again when it has new activity.
- Every tab groups its cards under headers that fold and open with a press: direct requests, team requests and drafts on To review; one group per state on My PRs; assigned, mentions and references on My issues.

### Changed

- My issues lists assigned issues and mentions in separate groups instead of one list.
- Hidden PRs and issues leave the tab and band counts, and `N hidden · show all` brings back only the current tab's cards.

## 0.3.1 — 2026-10-13

### Fixed

- The inbox no longer stays empty after its cache file is left half written, for example when the machine shuts down mid-write. A file that still cannot be read 10 seconds after it was written is fetched again and replaced, including one an earlier version left broken.
- Cache files are written to a temporary file beside them and moved into place with `mv`, so a session never reads half of one. Where there is no `mv`, as on Windows, they are written in place as before.

## 0.3.0 — 2026-10-07

### Added

- The review request carries one line describing how you usually review — language and tone, what you look at first, how you phrase requests — so Claude reviews the way you would. It is learned once a week from your own comments on up to 30 PRs you recently reviewed, and left out when there are fewer than five comments.
- Screenshots and recordings in the README, and the README in all nine languages.

### Changed

- `Review` keeps the drawer open and marks the card `Added`, so you can pick several PRs. Closing the drawer (Esc or ×) puts a review request for each added PR into the prompt at once, never the same PR twice.
- The review request no longer repeats the PR's summary; it keeps the warnings and what changed since your last review.
- Toasts that arrive together show one after another, 4.5 seconds apart, instead of only the last one.

## 0.2.0 — 2026-10-07

### Added

- `language` option: `auto`, or one of nine languages — English (`en`), Korean (`ko`), Japanese (`ja`), Simplified Chinese (`zh-CN`), Traditional Chinese (`zh-TW`), Spanish (`es`), Brazilian Portuguese (`pt-BR`), German (`de`) and French (`fr`). The band, drawer, toasts, the review request put into the prompt and the model-written summaries all follow it. `auto` follows Claude Code's `language` setting, then the system locale, then English.
- The interface and summaries in every language above; Korean was the only one before.
- CI: `claude plugin validate --strict` and `claude plugin test` on the tested Claude Code build.

### Changed

- The default language is now `auto`. A setup stays in Korean when its Claude Code `language` setting names Korean, or when that setting names none of the nine languages and the system locale is Korean; otherwise it switches to the language found, or to English. Set `language` to `ko` to keep Korean regardless.
- Summaries and hidden PRs are kept per language. After updating, every PR waiting for your review is summarized once more, and PRs hidden before the update show again until you hide them.

## 0.1.0 — 2026-10-07

### Added

- Band above the prompt counting what needs you, and the `/review-inbox` drawer.
- To review: PRs waiting for your review, each with a summary, why the PR exists and what it touches; re-requested PRs say what changed since your last review; `Review` and `Hide`.
- My PRs: your open PRs in the order you have to act on them, with new reviews (bots and thread replies included) since your latest commit.
- My issues: issues assigned to you, issues and PRs mentioning you, and references to your work from elsewhere in the last 30 days.
- Toasts for new review requests, new reviews and state changes on your PRs, and new assignments, mentions and references.
- `scope` and `githubUser` options.
