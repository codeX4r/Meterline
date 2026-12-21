# Retrospective

Evidence-backed working draft through the latest local implementation. The brief requires five first-person answers of 150–400 words each. The author's prompt experiment, independent verification, and self-ratings are still needed; this document does not invent them.

## 1. Hardest bug and investigation

The hardest verified issue so far was a production-only build failure while testing the analyzer. The cost-engine regression test, lint, and the TypeScript check passed. The production build still failed because the analyzer imported a TypeScript module through an alias ending in .mjs. TypeScript accepted the alias for type-checking, but Turbopack could not resolve the corresponding .mts source through that import. The build error pointed to the analyzer and showed how the alias mapped into the repository, which narrowed the problem to module resolution before any form or calculation could run.

The fix was to use the repo's existing convention for internal modules. The engine returned to a .ts source file, the app used an extensionless alias, and the Node regression test imported the .ts file directly. The production build then compiled and prerendered the homepage. A local Chrome smoke test exercised the CTA, submitted the form, and confirmed the monthly and annual report figures. The sequence established why the project needs both a production build and a browser check in addition to isolated tests. The test established the arithmetic, and the other checks established that a visitor could reach it.

## 2. Decision reversed during the week

Candidate from the implementation record. The engine briefly used an .mts source file to remove a Node module-type warning. The production build exposed an incompatible import at the app boundary, so the implementation returned to the repository's .ts and extensionless-import convention. Expand this with the author's own reasoning on the trade-off and any later product decision that was reversed.

## 3. Intake prompt evolution

Changed the prompt thrice
first prompt was not provinding answer in required schema by backend
second prompt was not giving inferred fields array - which denotes the values extracted by AI in workload and giving null values which caused problem , changed minimum value to be given is 0  not null .
third prompt suits the best
[Prompt and evaluation cases](PROMPTS.md)

## 4. AI coding tool use

Codex helped audit the brief against the repository, check published API prices, implement the manual analyzer and a deterministic engine, add the overlap regression test, and draft project documentation. For the redesign, Codex also reviewed browser screenshots and built Playwright coverage. The first full-page mobile capture exposed a blank method section caused by fully transparent scroll entrances. The revised animation keeps the text visible before and during its entrance. Codex's first attempt to remove the Node module warning caused a production module-resolution error, which surfaced during the build and was corrected. The applicant still needs to add their own account of which outputs they independently verified, what they withheld or distrusted, and an error they personally caught.

## 5. Self-ratings

I would rate myself 7/10 on discipline-
code quality - thats what keep improving as we work professionally
 design sense - i used credex based colors and gave preference to mininimal and simple UI.
 problem-solving - i solved the problem by comparing models.
 product thinking - i added  the model comparison mode.