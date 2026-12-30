# How the maths works

Every rule lives in [src/core.js](src/core.js). The numbers below are invented.

**Example course:** midterm 64/100 (weight 30), two assignments 100 and 95 (2.5 each), still open: assignments 3 and 4 (2.5 each), project (20), attendance (10), final (30). Target: 73 points.

| Question | Rule | Example |
| --- | --- | --- |
| What have I secured? | score ÷ max × weight, added up | 19.2 + 2.5 + 2.375 = **24.1** |
| What is lost? | the part of each scored item I did not get | **10.9** |
| What is open? | weights without a score. An empty score is waiting, a typed 0 is a real zero | **65** |
| Best I can still reach | secured + open | **89.1** |
| Average so far | secured ÷ weight already scored | 24.1 of 35 = **69%** |
| What do I need on the rest? | (target − secured) ÷ open | 48.9 of 65 = **75.3%** |
| What must the final be? | the same, after assuming every other open item | with project 85, assignments 95, attendance 100: **58** |

Needed scores are always rounded up, never down.

## State of a goal

Checked from top to bottom. The first match wins.

| State | When |
| --- | --- |
| No target | none is set |
| Blocked | weights add up to more than 100 |
| Reached or missed | nothing is open |
| Secured | the points in hand already reach the target |
| Out of reach | even full marks on everything open are not enough |
| On track | at least half the course is scored, including an exam, and carrying on at the average so far lands 5 or more points above the target |
| Unclear | weights are not all entered, or an average has an unknown count, so no honest % exists |
| Needs X% | everything else |

## What an open item will probably bring

1. Your average on the same kind of work. Midterm and final count as one kind.
2. Attendance: 100%.
3. Your average in the course.
4. Nothing scored yet: 70%.

A guess you type replaces this for "What must the final be?". It never counts as a score, and it does not change the list below.

"Points most likely to slip" is weight × (1 − that expectation), larger courses first. It leaves out courses whose target is out of reach.

## Letters

Grading is relative, so a total never gives a letter by itself.

- Posted letter: shown as fact.
- Cut-offs from an earlier year: a range, with 6 points either way.
- Cut-offs announced this term: no margin.
- No cut-offs, too little scored, or weights that do not add up: no letter.

## GPA

Letter points × credits ÷ credits, only for courses that have a letter. The room left for a goal is counted in half-grade steps of your **largest** open course, so the promise holds wherever you spend them.

## Attendance

Missing the fail share (25% by default) fails the course. With 26 classes, the 7th absence fails, so 6 are safe.

## Limits

- "On track" is a forecast. Strong coursework can hide a weak exam, so the needed % is always shown beside it.
- The margins (5 points for "on track", 6 for letters) were chosen from one finished term. Both can be changed in the settings.
