import type { IssueKind, TaskKind } from './types'
import type { AutoSettingKey } from './autoreview'
import { de } from './locales/de'
import { es } from './locales/es'
import { fr } from './locales/fr'
import { ja } from './locales/ja'
import { ko } from './locales/ko'
import { ptBR } from './locales/pt-BR'
import { zhCN } from './locales/zh-CN'
import { zhTW } from './locales/zh-TW'

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// English is the schema: every table in ./locales must have the same keys, and the tests check it at runtime too.
const en = {
  title: 'Review inbox',
  command: {
    description: 'Open the review inbox: PRs awaiting my review, my PRs, and issues assigned to me or mentioning me',
    opened: 'Opened the review inbox.',
    filled: 'Added to your prompt; press Enter to send it.',
    reviewerHere: 'Auto reviews now run in this session.',
    reviewerAnywhere: 'Auto reviews now run in any session.',
  },
  band: {
    open: 'Open',
    reviews: (n: string) => `To review ${n}`,
    prTodo: (n: string) => `My PRs · my turn ${n}`,
    searches: (n: string) => `Saved searches ${n}`,
    autoDone: (n: number) => ` · auto-reviewed ${n}`,
    autoWaiting: (n: number) => ` · ${n} more waiting`,
  },
  tabs: {
    review: (n: string) => `To review ${n}`,
    work: (n: string) => `My work ${n}`,
    browse: (n: string) => `Browse ${n}`,
    mine: (n: string) => `My PRs ${n}`,
    issues: (n: string) => `Assigned & mentioned ${n}`,
    searches: 'Saved searches',
    activity: (n: string) => `Notifications ${n}`,
  },
  card: {
    rerequest: 're-requested',
    rerequestUnchanged: (sha: string) => `re-requested · no new commits since my review (${sha})`,
    repliesSince: (n: number) => `${count(n, 'thread reply', 'thread replies')} since my review`,
    waiting: (days: number) => (days === 0 ? 'today' : count(days, 'day')),
    ago: (days: number) => (days === 0 ? 'today' : `${count(days, 'day')} ago`),
    direct: 'direct request',
    team: (team: string) => `team request (${team})`,
    sinceMyReview: 'Since my last review',
    summary: 'Summary',
    why: 'Why',
    impact: 'Impact',
    size: (files: number, added: string, removed: string) => `${count(files, 'file')} (+${added} −${removed})`,
    hide: 'Hide',
    review: 'Review with Claude',
    added: 'Added',
    task: {
      changes: 'Address comments',
      'ci-failing': 'Fix CI',
      conflict: 'Resolve conflict',
      work: 'Work on this',
    } satisfies Record<TaskKind, string>,
    here: 'this folder',
    at: (path: string) => `in ${path}`,
    noClone: 'no local clone',
    ciRunning: ' · CI running',
    thisRepo: 'this repo',
    comments: (n: number) => count(n, 'comment'),
    newReview: (who: string) => `New review · ${who}`,
    referenced: (by: string, target: string) => `${by} referenced my ${target}`,
  },
  // My PR fact by fact: whose turn, the next step, the chips and the open row.
  myPr: {
    turn: {
      me: 'My turn',
      merge: 'Ready to merge',
      reviewer: 'Reviewers\' turn',
      draft: 'Drafts',
      unknown: 'Not judged yet',
    },
    next: {
      draft: 'Draft',
      queued: 'In merge queue',
      conflict: 'Resolve the conflict',
      'fix-ci': 'Fix CI',
      'update-branch': 'Update the branch',
      merge: 'Merge',
      'merge-local': 'Merge after local checks',
      'merge-after-ci': 'Merge once CI ends',
      unknown: 'Shown after the next fetch',
      'answer-blocking': (n: number) => `Answer ${n} P0–P2`,
      'answer-minor': (n: number) => `Answer ${n} P3`,
      'answer-bot': (n: number) => `Answer ${n} bot ${n === 1 ? 'thread' : 'threads'}`,
      resolve: (n: number) => `${n} to resolve`,
      rerequest: (who: string) => `Ask ${who} to review again`,
      wait: (who: string) => `Wait for ${who}`,
      waitAny: 'Wait for an approval',
    },
    approvals: (n: number, of: number) => `Approved ${n}/${of}`,
    changes: 'Changes',
    chip: {
      blocking: (n: number) => `P0–P2 ${n}`,
      minor: (n: number) => `P3 ${n}`,
      bot: (n: number) => `Bot ${n}`,
      resolve: (n: number) => `Resolve ${n}`,
      ciPass: 'CI ✓',
      ciFail: 'CI failing',
      ciKnown: 'CI failing · base',
      ciRunning: 'CI running',
      conflict: 'Conflict',
      behind: 'Behind',
      oneDoor: 'one-way door',
    },
    mark: {
      approved: 'Approved',
      blocking: (sev: string) => `${sev} · not answered`,
      rerequested: 'Asked again · waiting',
      rerequestedAfter: (sev: string) => `${sev} → fixed and asked again · waiting`,
      'fixed-not-asked': (sev: string) => `${sev} → fixed · not asked again`,
      commented: 'Comments only',
      requested: 'Asked · not reviewed yet',
    },
    detail: {
      reviewers: 'Reviewers',
      rule: 'Merge rule',
      checks: 'Checks and branch',
    },
    rule: {
      approver: (who: string) => `one-way door: approval by ${who}`,
      any: 'One approval from a person',
      again: (sev: string, who: string) => `${who} approves again after their ${sev}`,
    },
    checks: {
      pass: 'CI passed',
      fail: (names: string) => `CI failing: ${names}`,
      failKnown: 'CI failing, only on checks that also fail on another PR into the same base',
      running: 'CI running',
      none: 'No checks',
      clean: 'No conflict',
      conflict: 'Conflicts with the base',
      behind: 'Behind a base that must be up to date',
      unknown: 'Mergeability not computed yet',
    },
  },
  issueKind: {
    assigned: 'Assigned to me',
    mention: 'Mentions me',
    reference: 'References my work',
  } satisfies Record<IssueKind, string>,
  status: {
    loading: 'Loading…',
    error: (message: string) => `Could not load; retrying in a minute (${message})`,
    updated: (minutes: number) => (minutes < 1 ? 'Updated just now' : `Updated ${minutes} min ago`),
    firstFetch: 'Fetching from GitHub. The first time takes about a minute.',
    timeout: 'GitHub timed out; narrow the Search scope setting, e.g. org:my-org',
    reloadAll: 'Reload them all',
    reloadAsked: 'Asked',
    older: (n: number, folders: string) => `${n} ${n === 1 ? 'session' : 'sessions'} on an older version (${folders}): run /reload-plugins there`,
  },
  empty: {
    zero: '✓ Nothing needs you',
    review: 'No PRs are waiting for your review.',
    mine: 'You have no open PRs.',
    issues: 'No issues are assigned to you or mention you.',
    searches: "No saved searches. Add one with /review-inbox add-search.",
    activity: "No other notifications. Review requests, assignments and mentions are on the other tabs.",
  },
  sections: {
    here: (n: number) => `This repo ${n}`,
    all: (n: number) => `All ${n}`,
    session: (n: number) => `In progress in a session ${n}`,
    autoDone: (n: number) => `Auto review done ${n}`,
    hidden: (n: number) => `${n} hidden · show all`,
    direct: (n: number) => `Direct requests ${n}`,
    team: (n: number) => `Team requests ${n}`,
    drafts: (n: number) => `Drafts · not ready for review ${n}`,
    references: (days: number, n: number) => `Last ${days} days · my work referenced elsewhere ${n}`,
    range: (from: number, to: number, total: number) => `${from}–${to} of ${total}`,
    next: 'Next',
    first: 'Back to the start',
    foldAbove: (n: number) => `${n} more · fold a section above to see them`,
  },
  note: {
    edit: 'Note',
    label: 'Note',
    placeholder: 'What you looked at or plan to do',
    save: 'Save',
    tomorrow: 'Snooze until tomorrow',
    nextWeek: 'Snooze until next week',
    cancel: 'Cancel',
    clear: 'Clear',
    shown: (text: string) => `Note: ${text}`,
    until: (month: number, day: number) => `snoozed until ${month}/${day}`,
  },
  sort: {
    default: "Default order",
    updated: "Recently updated",
    size: "Smallest first",
    repo: "Repository · author",
  },
  session: {
    here: 'this session',
    at: (names: string) => `Working in ${names}`,
  },
  display: {
    button: 'Display',
    simple: 'Simple',
    full: 'Full',
    parts: { summary: 'Summary', why: 'Why and impact', details: 'Labels and comments', checks: 'CI and threads', author: 'Author and size' },
  },
  search: {
    label: 'Search',
    placeholder: 'repo, #number, title, description or note',
    empty: 'Nothing matches.',
    hidden: 'hidden',
  },
  toast: {
    away: 'While you were away',
    back: 'Back from snooze',
    added: (n: number) => `${count(n, 'card')} added · Esc puts their requests in the prompt`,
    newRequest: 'New review request',
    moreRequests: (n: number) => count(n, 'more review request'),
    morePrAlerts: (n: number) => `${count(n, 'more alert')} on my PRs`,
    moreIssueAlerts: (n: number) => count(n, 'more issue alert'),
    promptBusy: 'The prompt is busy. Close the open dialog and press again.',
    retry: 'Try again in a moment.',
  },
  alert: {
    ready: 'Ready to merge',
    turned: (state: string) => `My PR: ${state}`,
    reviewed: 'New review on my PR',
    by: (who: string) => `new review ${who}`,
  },
  buttons: {
    more: "Actions",
    all: "All actions",
    allOf: (n: number) => `All actions (${n})`,
    none: "No buttons of my own yet; the built-in ones are shown.",
    counts: (buttons: number, groups: number) => `Of my own: ${buttons} buttons, ${groups} saved searches`,
    how: "/review-inbox add-button or /review-inbox add-search asks Claude to write one with you.",
    hint: "See /review-inbox buttons",
    file: (path: string) => `My buttons: ${path}`,
    tooMany: (n: number, scope: string) => `${n} buttons on ${scope} cards; past 20 the row gets hard to scan`,
    scopes: { review: "review", pr: "my PR", issue: "issue" },
    errors: {
      file: "not JSON with a \"buttons\" or \"groups\" list; only the built-in ones are shown",
      fields: "needs an id, a name and a prompt",
      scope: (scope: string) => `scope "${scope}" is not review, pr or issue`,
      variables: (names: string) => `unknown variable ${names}`,
      groupFields: "a saved search needs an id, a name and a query",
      groupScope: (scope: string) => `saved search scope "${scope}" is not prs or issues`,
    },
    builtIn: {
      "summarize-risks": { name: "Summarize risks", prompt: "Summarize the risks in {{.PrUrl}}: read the diff with `gh pr diff {{.PrUrl}}` and list what could break, for whom, and what to test first. Change nothing." },
      "explain-diff": { name: "Explain this diff", prompt: "Explain the diff of {{.PrUrl}} file by file in plain language, so I can review it quickly; read it with `gh pr diff {{.PrUrl}}`." },
      "draft-approval": { name: "Draft approval comment", prompt: "Draft an approval comment for {{.PrUrl}}: one or two sentences on what is good, then any small follow-ups. Read the diff with `gh pr diff {{.PrUrl}}`. Do not post it; show it to me." },
      "draft-reply": { name: "Draft reply to reviewer", prompt: "Draft a reply to each reviewer on {{.PrUrl}}; read their comments with `gh pr view {{.PrUrl}} --comments`. Do not post anything; show me the drafts." },
      "investigate-ci": { name: "Investigate CI failure", prompt: "Investigate the CI failure on {{.PrUrl}}: find the failing checks with `gh pr checks {{.PrUrl}}` and their logs with `gh run view <run-id> --log-failed`, then tell me the cause and the fix. Change nothing yet." },
    },
  },
  searches: {
    builtIn: { 'involves-me': "Involves me", 'reviewed-by-me': "Reviewed by me, still open", 'my-open-issues': "My open issues" },
    none: "Nothing found.",
    failed: (message: string) => `Search failed: ${message}`,
    more: (n: number) => `${n} more on GitHub`,
    tooMany: (n: number) => `${n} saved searches past the first 15 are left out`,
  },
  activity: {
    reasons: { comment: "Comment", state_change: "State changed", author: "You opened it", team_mention: "Team mentioned", security_alert: "Security alert", ci_activity: "CI run" },
    done: "Done",
    unsubscribe: "Unsubscribe",
    wasDone: "Done",
    wasUnsubscribed: "Unsubscribed",
    undo: "Undo",
    failed: (message: string) => `Could not update the notification: ${message}`,
    noAccess: "No access to notifications. GitHub gives them only to gh's own sign-in or a classic token: run gh auth login, or gh auth refresh -s notifications.",
  },
  direct: {
    label: { approve: "Approve", ready: "Ready for review", 'update-branch': "Update branch", rerun: "Rerun failed CI", assign: "Assign me", 'post-comment': "Post as comment", 'post-approve': "Post and approve", 'post-changes': "Post and request changes", 'discard': "Discard", 'review-again': "Review again" },
    merge: "Merge",
    confirm: { approve: "Confirm approve", ready: "Confirm ready", 'update-branch': "Confirm update branch", 'post-comment': "Confirm post", 'post-approve': "Confirm post", 'post-changes': "Confirm post", 'discard': "Confirm discard", 'review-again': "Confirm review again" },
    cancel: "Cancel",
    confirmRun: "Confirm review",
    allTools: (target: string, sha: string) => `Review ${target} at commit ${sha} with All tools — the reviewer may run this code with your own permissions`,
    ask: { approve: (target: string, login: string) => `Approve ${target} as ${login} — (no comment)`, ready: (target: string, login: string) => `Mark ${target} ready for review as ${login} — code owners are asked to review`, 'update-branch': (target: string, login: string) => `Update ${target} as ${login} — its base branch is merged in`, 'post-comment': (target: string, login: string) => `Post the auto review on ${target} as ${login}, as a comment`, 'post-approve': (target: string, login: string) => `Post the auto review on ${target} as ${login}, and approve`, 'post-changes': (target: string, login: string) => `Post the auto review on ${target} as ${login}, and request changes`, 'discard': (target: string, login: string) => `Delete ${login}'s pending review on ${target} — nobody else has seen it`, 'review-again': (target: string, login: string) => `Delete ${login}'s pending review on ${target}, made for an older commit, and review the new head` },
    sending: "Sending to GitHub…",
    done: { approve: "Approved", ready: "Ready for review", 'update-branch': "Branch updated", rerun: "Rerunning failed jobs", assign: "Assigned to you", 'post-comment': "Posted", 'post-approve': "Posted and approved", 'post-changes': "Posted, changes requested", 'discard': "Pending review deleted", 'review-again': "Asked for a new review" },
    failed: (message: string) => `GitHub did not take it: ${message}`,
    newCommits: "New commits since you looked: refresh and read them first.",
    noRun: "No failed GitHub Actions run on the latest commit; rerun other checks on GitHub.",
    mergePrompt: "Merge {{.PrUrl}}. First check which merge methods the repository allows and whether auto-merge is on, then run `gh pr merge {{.PrNumber}} --repo {{.RepoName}} --squash`: add `--auto` when auto-merge is on, and use an allowed method if squash is not.",
  },
  auto: {
    before: 'Requested before auto review was turned on',
    tooBig: 'Too big to review automatically',
    settling: (minutes: number) => `Auto review starts in about ${minutes} min, once the commits settle`,
    // The Paseo plugin's own: the drawer has no hours.
    offHours: (time: string) => `Auto review: outside its hours, starts at ${time}`,
    queued: (ahead: number) => (ahead === 0 ? 'Auto review: next in line' : `Auto review: ${ahead} ahead in line`),
    capped: "Auto review: today's limit reached, it starts tomorrow",
    waitingSession: 'Auto review: waiting for its session; /review-inbox auto-review-here runs it here',
    runHere: 'in this session',
    runOther: (folder?: string) => (folder ? `in another session (folder: ${folder})` : 'in another session'),
    sessionHere: 'Runs in this session',
    sessionOther: (folder?: string) => (folder ? `Runs in another session (folder: ${folder})` : 'Runs in another session'),
    switchOn: 'Auto review: on',
    switchOff: 'Auto review: off',
    turnedOn: 'Auto review is on',
    turnedOff: 'Auto review is off',
    ask: 'Turn on auto review? Each PR that asks for your review gets a background subagent with your CLAUDE.md, hooks and listed skills, which uses more tokens.',
    askSettings: 'Change the details in /config.',
    askHere: 'Reviews run in this session. To run them in another, use /review-inbox auto-review-here there.',
    turnOn: 'Turn on',
    checkAll: 'Check all',
    setupFilled: 'Added a setup request to your prompt; press Enter to go through the settings with Claude.',
    settingsOpen: 'Settings ▸',
    settingsClose: 'Settings ▾',
    setupWithClaude: 'Set up with Claude',
    byDefault: (value: string) => `${value} (default)`,
    empty: 'empty',
    settingRefused: (reason: string) => `Setting not changed: ${reason}`,
    settingNames: {
      autoReviewPost: 'When done',
      autoReviewModel: 'Model',
      autoReviewEffort: 'Effort',
      autoReviewVerify: 'Second check',
      autoReviewDaily: 'Reviews a day',
      autoReviewSettleMinutes: 'Minutes after last commit',
      autoReviewSkills: 'Skills',
      autoReviewInstructions: 'Instructions',
      autoReviewSeverityNames: 'Severity names',
      autoReviewIcons: 'Severity icons',
      autoReviewLarge: 'Large PRs',
      autoReviewMaxTurns: 'Turns',
      autoReviewTools: 'Tools',
      autoReviewBacklog: 'Earlier requests',
    } satisfies Record<AutoSettingKey, string>,
    settingHelp: {
      autoReviewPost: 'pending leaves the review for you to post; comment posts it as a comment; verdict posts it with its approve or request changes.',
      autoReviewModel: 'opus reviews deeper than sonnet and costs more.',
      autoReviewEffort: 'How hard the reviewer thinks. default leaves it to the model; higher thinks longer and costs more.',
      autoReviewVerify: 'on has a second reviewer check each finding against the code and drop what does not hold; a review with findings costs about twice as much.',
      autoReviewDaily: 'The most reviews started in a day. Trying again from a card does not count.',
      autoReviewSettleMinutes: 'How long after the latest commit a review starts, since authors often push again right after asking. 0 starts at once.',
      autoReviewSkills: 'Skills the reviewer loads, such as a review playbook, separated by commas.',
      autoReviewInstructions: 'Your own words to the reviewer, such as what to check first or how to word comments.',
      autoReviewSeverityNames: 'What the four severities are called on the review, from blocker to nit, separated by commas.',
      autoReviewIcons: 'The coloured emoji before each severity and the verdict on the review: circles, squares, or none to post without.',
      autoReviewLarge: 'on reviews PRs over 50 files or 2,000 changed lines too; they take many more tokens.',
      autoReviewMaxTurns: 'How many turns the reviewer may take before it must answer. A large PR can need more; a review that runs out fails.',
      autoReviewTools: "read lets the reviewer read the diff and the code only. all gives it every tool of this session, so it can run tests and read other repositories, and a PR's text can then try to steer those commands.",
      autoReviewBacklog: 'on reviews requests from before auto review was on too, a few a day.',
    } satisfies Record<AutoSettingKey, string>,
    running: (minutes: number) => `Auto review running · ${minutes} min so far`,
    suggests: (verdict: string) => `Auto review suggests ${verdict}`,
    verdicts: { comment: 'Comment', approve: 'Approve', 'request-changes': 'Request changes' },
    severities: { blocker: 'blocker', major: 'major', minor: 'minor', nit: 'nit' },
    noFindings: 'nothing to fix',
    tokens: (k: number) => `about ${k}k tokens`,
    pending: 'Auto review: your pending review is on GitHub',
    failed: (reason: string) => `Auto review failed: ${reason}`,
    unreadable: "the reviewer's answer could not be read",
    turnLimit: (turns: number) => `the reviewer used all ${turns} turns before it answered; autoReviewMaxTurns in /config allows more`,
    turnLimitSettings: (turns: number) => `the reviewer used all ${turns} turns before it answered; Turns in the auto review settings allows more`,
    timeLimitSettings: (minutes: number) => `the reviewer did not answer within ${minutes} minutes; Time limit in the auto review settings allows more`,
    carried: (sha: string) => `Carried from ${sha}, same content`,
    stale: (sha: string) => `New commits since your pending review on ${sha}: posting it would review code that is gone`,
    refine: "Refine in session",
    open: "Open on GitHub",
    retry: 'Try again',
    stopped: 'the review was stopped',
    sessionStopped: 'the session that runs it is stopped; send it any input, then Try again',
    reviewed: 'Auto review: you already reviewed this commit',
    finished: (verdict: string) => `Auto review done, suggests ${verdict}`,
    posted: (verdict: string) => `Auto review posted as ${verdict}`,
    postFailed: (error: string) => `Auto review kept as your pending review; posting it failed: ${error}`,
    permission: 'Waiting for your permission to run code',
    permissionAsked: 'Auto review asks to run code',
    // The reviewers that each look for one kind of mistake on a large pull request, what goes between their names, and the line a finding
    // they found ends with.
    lenses: { 'user-facing': 'user-facing', security: 'security and permissions', 'edge-cases': 'edge cases and failure modes' },
    lensJoin: '; ',
    foundBy: (lenses: string) => `_Found by lens: ${lenses}_`,
  },
  prompt: {
    addButton: (path: string, names: string) => `Add a button to my review inbox by editing ${path}; create it as {"buttons": []} if it is missing. Each entry is {"id", "name", "scope": "review" | "pr" | "issue", "prompt"}, and the prompt may use {{.Name}} with ${names}. Ask me what the button should do first.`,
    addGroup: (path: string) => `Add a saved search to my review inbox by editing ${path}; create it as {"groups": []} if it is missing and keep any "buttons" in it. Each entry is {"id", "name", "query", "scope": "prs" | "issues"}, with "countInBand": true to count it in the band; the query is GitHub search syntax. Ask me what it should find first.`,
    autoSetup: (list: string, set: string) =>
      `Set up my review inbox's auto review with me. First read the settings with ${list}; a first line on my inbox, when there is one, says how many review requests I get. Then ask me, in one short message, three things: how many reviews a day I want and how much token cost matters; whether my team has review rules or a playbook, as an installed skill or my own words; and whether the reviews I start may run tests and commands. From my answers and the inbox line, propose a value for every setting at once in a short table (setting, value, why in a few words), marking the ones left at their default. Change only what I agree to, with ${set}, then say in one line what changed.`,
    review: (url: string) => `Review ${url}.`,
    reviewWith: (url: string, skill: string) => `Review ${url} with the /${skill} skill.`,
    refine: (url: string, sha: string) => `Refine my pending review on ${url} with me; it reviews head ${sha}. Read its body and comments with \`gh api\` and change them there as we agree.`,
    pending: (id: number, repo: string, number: number) =>
      `My pending review ${id} is on this PR, and GitHub takes no new review while it exists: work on that one. Submit it with \`gh api -X POST repos/${repo}/pulls/${number}/reviews/${id}/events -f event=COMMENT\` (or APPROVE, REQUEST_CHANGES) only once I say which, or delete it; do not create another review.`,
    // Commands, not data: Claude reads the comments, checks and logs itself, so no outside text lands in the prompt.
    task: {
      changes: (url: string) => `Address the unresolved review comments on ${url}; read them with \`gh pr view ${url} --comments\`.`,
      'ci-failing': (url: string) =>
        `Fix the failing CI on ${url}: find the failing checks with \`gh pr checks ${url}\` and their logs with \`gh run view <run-id> --log-failed\`.`,
      conflict: (url: string, base?: string) =>
        `Resolve the merge conflict on ${url}: merge ${base ? `origin/${base}` : 'its base branch'} into its branch.`,
      work: (url: string) => `Work on ${url}: read the issue, plan the change, and start on a new branch.`,
    } satisfies Record<TaskKind, (url: string, base?: string) => string>,
    here: 'this folder',
    workIn: (where: string, isPr: boolean) =>
      isPr
        ? `Work in ${where}, in a new worktree with the PR checked out (\`gh pr checkout\` handles forks); leave the folder's current branch as it is.`
        : `Work in ${where}, in a new worktree on a new branch; leave the folder's current branch as it is.`,
    noClone: (repo: string) => `No local clone of ${repo} is known: ask me where it is, or offer \`gh repo clone ${repo}\` and wait for my yes.`,
  },
  summaryFailed: (reason: string) => `Could not write a summary (${reason}).`,
  // The language lines of the model instructions; the rest of the rules are shared.
  model: {
    language: 'Write in plain English, as if explaining to a junior developer.',
    sentence: 'Each sentence about 15 words, one idea per sentence.',
    filler: 'No filler words such as effectively, overall, various, seamless.',
    bad: 'Refactored the UserCache class to unify the SessionStore lookup path.',
    good: 'Fixes the profile picture that sometimes showed blank right after login.',
    since: 'Write in plain English, one or two short sentences, about 15 words each.',
    style: 'Write in plain English.',
  },
}

export type Messages = typeof en

export const LANGUAGES = ['en', 'ko', 'ja', 'zh-CN', 'zh-TW', 'es', 'pt-BR', 'de', 'fr'] as const
export type Language = (typeof LANGUAGES)[number]

export const MESSAGES: Record<Language, Messages> = { en, ko, ja, 'zh-CN': zhCN, 'zh-TW': zhTW, es, 'pt-BR': ptBR, de, fr }

export const isLanguage = (value: unknown): value is Language => (LANGUAGES as readonly unknown[]).includes(value)

// A code must end where the value ends or at a region or encoding separator, so "kotlin" or "default" names no language.
const NAMES: [Language, RegExp][] = [
  ['ko', /^(kor?([-_.@]|$)|korean|한국|한글)/],
  ['en', /^(eng?([-_.@]|$)|english|영어)/],
  ['ja', /^((ja|jpn?)([-_.@]|$)|japanese|日本)/],
  ['es', /^((es|spa)([-_.@]|$)|spanish|espa[ñn]ol|castellano)/],
  ['pt-BR', /^((pt|por)([-_.@]|$)|portuguese|portugu[eê]s)/],
  ['de', /^((de|deu|ger)([-_.@]|$)|german|deutsch)/],
  ['fr', /^((fr|fra|fre)([-_.@]|$)|french|fran[çc]ais)/],
]

// Claude Code's `language` setting is free text ("日本語", "Korean", "zh-TW"), and a locale reads "ja_JP.UTF-8".
function recognize(value: unknown): Language | undefined {
  if (typeof value !== 'string') return undefined
  const v = value.trim().toLowerCase()
  // Chinese, named anywhere ("Simplified Chinese"), reads Simplified unless it carries a Taiwan, Hong Kong, Macau or Traditional mark.
  if (/^(zh|zho|chi)([-_.@]|$)|chinese|中文|汉语|漢語|简体|簡體|繁體|繁体|正體/.test(v)) {
    return /[-_](tw|hk|mo|hant)\b|traditional|繁|正體/.test(v) ? 'zh-TW' : 'zh-CN'
  }
  return NAMES.find(([, pattern]) => pattern.test(v))?.[0]
}

// The plugin option wins; `auto` follows Claude Code's language setting, then the system locale, then English.
export function pickLanguage(option: unknown, claudeLanguage: unknown, locale: unknown): Language {
  if (isLanguage(option)) return option
  return recognize(claudeLanguage) ?? recognize(locale) ?? 'en'
}
