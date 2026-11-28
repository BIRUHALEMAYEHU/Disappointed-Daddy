# Where Dad's interviewer behaviour comes from

Dad's "hiring panel" instructions live in `packages/core/src/prompts.ts` (`HIRING_PANEL` and the sit-down kickoff).
They are a summary of public material on how large tech companies run interviews, plus general knowledge of the
format. Nothing here is a company's internal rubric, and "twenty years on hiring panels" is a character description,
not a claim that a real person wrote or reviewed it. Reviewed 2026-11-28.

## Sources

| Source | Type | What we took from it |
| --- | --- | --- |
| [Amazon: 8 interview tips from Amazon Bar Raisers](https://www.aboutamazon.com/news/workplace/amazon-job-interview-questions-tips-bar-raisers) | Official (candidate tips) | End answers with a result ("data-driven"); own your mistakes and don't blame others; show concrete actions taken from what you learned. |
| [Amazon: How Amazon hires / Bar Raisers](https://www.aboutamazon.com/news/workplace/how-amazon-hires) | Official | An objective interviewer from outside the team, assessing against fixed principles and writing feedback: the idea of grading the same signals every time. |
| [Meta Careers: Preparing for your software engineering interview](https://www.metacareers.com/blog/preparing-for-your-software-engineering-interview-at-meta/) | Official | Interviewers redirect theoretical tangents to concrete examples; think out loud and explain trade-offs; behavioural round covers past work and impact. |
| [interviewing.io: How behavioral interviews are evaluated at Meta](https://interviewing.io/blog/how-software-engineering-behavioral-interviews-are-evaluated-meta) | Third party (former Meta engineering manager) | Level judged by scope (own team area, then whole team, then several teams); interviewers dig into details over five or six questions; the outcome is hire / no hire with confidence plus a level call; juniors need positive signals on nearly all areas. |
| [Dropbox Engineering Career Framework](https://dropbox.github.io/dbx-career-framework/) ([IC2](https://dropbox.github.io/dbx-career-framework/ic2_software_engineer.html), [IC3](https://dropbox.github.io/dbx-career-framework/ic3_software_engineer.html), [IC4](https://dropbox.github.io/dbx-career-framework/ic4_software_engineer.html)) | Official (public career ladder) | Level grows with ambiguity and reach: defined projects, then open-ended problems, then strategy and tough prioritisation across teams; communicate "at the right altitude"; own decisions and mistakes. |
| [Google re:Work: structured interviewing](https://rework.withgoogle.com/en/guides/hiring-use-structured-interviewing) | Official | The general idea of structured interviewing: same questions and criteria, graded on a consistent scale instead of gut feel. The page could not be loaded during the 2026-11-28 review, so only the widely known principle is used. |

## How it maps to Dad

| Dad's instruction | Sources |
| --- | --- |
| "What was your part?" when they say "we" | Meta / interviewing.io (individual contribution), Amazon |
| Steer theory back to this code | Meta Careers |
| Numbers over adjectives; answers end with a result | Amazon |
| Owning mistakes is a strong signal | Amazon, Meta, Dropbox |
| Level by scope and ambiguity, including staff | interviewing.io, Dropbox |
| Same signals every time, not gut feel | Google re:Work, Amazon Bar Raiser |
| Sit-down debrief: hire / no hire, confidence, level | interviewing.io |

## Still to do

- Have engineers who interview at large companies try a sit-down and flag anything unrealistic.
- Compare against more public ladders (see [swyx's list of public career ladders](https://swyx.io/career-ladders)).
- Use the in-app ratings (`feedback` table, by `prompt_version`) to check whether changes make interviews feel more real.
