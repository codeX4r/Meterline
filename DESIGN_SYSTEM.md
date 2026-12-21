# MeterLine interface

MeterLine is the public-facing name for the MeterLine assignment’s LLM cost optimizer. The homepage, editor and report share the same route. The design borrows Credex’s use of green and its emphasis on cost visibility. The example chart uses the local cost engine and a labeled sample workload. Provider names identify pricing coverage.

## Tokens

The shared tokens live in `src/app/globals.css` and map onto the shadcn Nova variables. `components.json` retains `base-nova`.

| Role | Value or scale |
| --- | --- |
| Base surface and text | Paper `#fafbf7`, ink `#142b22` |
| Actions and focus | Pine `#15563e`, focus green `#247554` |
| Chart and report | Forest `#142c24`, highlight mint `#c7f1b5` |
| Quiet regions | Hero `#f0f4eb`, workspace `#edf2e9`, white cards |
| Structure | `#d7e0d6` dividers, `#a5b5a8` input outlines |
| Typography | Geist Sans for copy, navigation, and display. Geist Mono for chart annotations. Tabular numerals for financial comparisons. |
| Layout | 76rem content maximum, 20–48px page gutters, fluid section spacing, minimum 44px controls |
| Depth | One restrained elevation for the example ledger and the workbench, with borders for internal grouping |

## Components and behavior

- The shared wordmark appears in navigation and footer. On narrow screens, the menu opens with a native disclosure, accepts Escape, and closes when navigation moves to a section.
- The hero previews current and scenario spend from the same engine used in the analyzer. Its scale starts at zero, with amounts and model names available as text.
- The editor reuses the Nova button and native form controls. Pricing assumptions are grouped in a disclosure. Existing validation focuses invalid inputs, including fields inside that disclosure. The editor preserves the existing local draft format.
- The report focuses its heading on successful calculation and starts with monthly and annual savings. It retains per-line figures, ordered contributions and evidence links. Chart lengths represent absolute contributions and signed currency values remain visible.
- The homepage is prerendered. The mobile menu and workload editor have separate client boundaries. The browser-only draft editor retains its Suspense fallback.

## Motion

Micro-interactions use 160ms. Disclosure content enters over 240ms. The report enters over 320ms. The hero and ledger use a 650–700ms opening sequence. Scale and translate animations leave layout geometry stable. The method steps settle on scroll while staying readable. Same-page anchor navigation uses CSS smooth scrolling when the system?s reduced-motion preference is off. The `prefers-reduced-motion` media query disables the entrance and chart animations.

## Verification

Use `npm run test:e2e` after installing Chromium with `npx playwright install chromium`. To use an installed browser, set `PLAYWRIGHT_CHANNEL=chrome`. Set `PLAYWRIGHT_BASE_URL` to target an already running app, or let the Playwright configuration start its own development server. The suite covers six widths, keyboard navigation, local persistence, validation, calculation, and axe checks.
