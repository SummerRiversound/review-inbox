# Paseo look

The Paseo plugin's inbox, picked on 2026-11-28 from three mockups (open cards as in the mod, folding rows, a list with a detail screen): folding rows, the mod's review and My work tabs drawn as Paseo draws its own panels. Tokens and components are in `paseo/DESIGN.md`.

## Rules

1. One line per pull request or issue: where it is from, its name and one line of summary, with the waiting days or state on the right. A press opens that row alone and the tab remembers it.
2. The mod's order and words inside an open row: summary, why, impact with risks marked, author and size, the auto review line, then the buttons.
3. The mod's colours by meaning: a request waiting 3 days turns warning, 14 days danger; my PR's state word takes its colour; drafts stay muted.
4. Paseo's way of drawing a panel: bordered rounded groups on surface colours, muted second lines, tags flush right, chevrons on what folds, and every group folds from its header and stays folded per tab. Theme keys only.
5. No terminal marks: no bracket buttons, no coloured bar at the left edge, no full URLs printed in the text.
6. Buttons fill the agent's prompt and leave sending to the person. The GitHub link sits at the right edge, so a narrow panel keeps the text buttons on one line.
7. The sidebar row counts direct and team requests, coloured by the oldest wait, and opens the full screen. New requests are announced once: a device notice on Paseo 0.18 or later, a toast before it.
8. Touch targets reach 44 points on phones and narrow windows.

## Review desk and workspace review state

Picked on 2026-11-30 from mockups of the full screen (tabs with two columns, or sections with three columns) and of where a workspace shows its PR's review state (sidebar badge, composer button, both). The desk then kept the panel's tabs, so nothing that the panel showed at once takes a press per section.

9. The panel in the Explorer keeps its folding rows. Only the screen opened from the sidebar row becomes the desk, as Linear lays out its inbox: rows on the left, the picked one in full on the right.
10. The panel's two tabs sit above the desk, and the list holds every section of the tab at once under a header with its count that folds the section, as the panel's groups fold; pressing a folded section on the left opens it again. Graphite's section list with counts sits left of the rows and moves the list to a section; it filters nothing. My PRs take one section a state, coloured as the state. Counts are hidden until a first fetch.
11. Below 960 points of width the picked row replaces the list, with Back; on a phone the screen is the folding list.
12. A workspace row says only what Paseo does not: the review state of my PR on that branch (changes requested, approved, new reviews) and who. Paseo already shows the PR's number, state and CI.
13. Labels on the sidebar row and above the composer are cut at about a dozen characters, so they take a short word and a count; the whole sentence is the accessibility label and the tooltip.
14. A button above the composer fills that agent's prompt and does not send it. Saying where to work is left out, since the workspace already has the PR's branch.

## Hierarchy and meaning

Picked on 2026-11-30, after the desk read flat: section headers looked like the rows' source lines, the picked row was hard to find, and only the wait carried colour.

15. Group and section headers, and the detail's Why and Impact labels, are in foreground at the name's weight; the detail's blocks are spaced apart.
16. The open or picked row has an accent edge on its left as well as the darker surface; the chosen tab has an accent border.
17. Urgency shows where the eye scans: a dot in the tag's colour before a row that needs me soon, the left column's count in the colour of its most urgent row, and the auto review line in its verdict's colour. Re-requested is a small flag, not words in the source line.
18. A section has one name everywhere: the desk's headers are the panel's group headers word for word, and the left column uses the start of the same name.

## Motion and auto review status

Picked on 2026-11-30, after folding and picking felt abrupt and the inbox gave no way to see auto review or reach its settings.

19. Folds grow and shrink with a turning chevron, a picked row or a new tab fades up, presses dip and spring back, hovered rows tint. Every motion is short and decelerating, and Reduce Motion turns it off.
20. A line above the tabs shows auto review's state and what it is doing, opens to the options it runs with, and leads to the settings, as does a gear beside refresh.
21. A device notice for a new request opens the inbox screen on that request, unfolded, open and flashed twice.
