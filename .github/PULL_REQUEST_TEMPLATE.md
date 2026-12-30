<!--
Guide: https://github.com/owklama/antseed-studio/blob/main/docs/CONTRIBUTING.md
Security problem or funds at risk? Do not open a PR. Report privately: https://github.com/owklama/antseed-studio/security/advisories/new
-->

## Problem

<!-- What is wrong or missing, and who it affects. -->

## Change

<!-- What you changed, what a person using the studio will notice, and what you left out on purpose. -->

## Issue

<!--
Feature or behaviour change: write `Closes #<issue>` for its feature request. A feature nobody agreed to may be closed with a short no.
Bug fix, docs or tests: no issue needed. Write `Closes #<issue>` if there is a bug report, or "No issue".
-->

- Type: <!-- bug fix / feature or behaviour change / docs or tests -->
- Touches a money path: <!-- yes / no. The list: docs/CONTRIBUTING.md#money-paths -->

Closes #

## Evidence

<!--
"Tests pass" alone is not evidence.
Bug fix: name the test that fails without the fix. Paste its failing output (before) and passing output (after). The test's name must appear in the output. On a money path this test is mandatory.
UI bug fix: the test, and before and after screenshots. Other UI change: before and after screenshots.
Feature: the tests you added and the commands you ran. No test possible: say why, and what you checked by hand.
Hide wallet addresses, balances, keys and transaction hashes. Put long output in a <details> block.
Delete lines that do not apply.
-->

- Test:
- Before:
- After:
- Not checked:

## Checklist

- [ ] One problem only. No unrelated changes.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` pass, and `pnpm test:e2e` when a page or a flow changed.
- [ ] I updated the README or docs/STATUS.md when behavior changed.
- [ ] Nothing in this change spends money without a button that states its price.
- [ ] I have read the whole diff and I am responsible for it, including any code a tool wrote.
