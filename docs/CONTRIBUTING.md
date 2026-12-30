# Contributing to Antseed Studio

This guide is for people who want to change this repository, and for coding agents working for
them ([AGENTS.md](../AGENTS.md) holds the agents' rules). Read it before you open an issue or a
pull request (PR).

## Read This First

- Antseed Studio has one maintainer with limited review time. Opening a PR does not oblige the
  maintainer to review or merge it.
- Most likely to be accepted: focused bug fixes, with [evidence](#evidence).
- Least likely to be accepted: features nobody agreed to, rewrites and unrelated cleanup. These
  may be closed with a one-line reason. That is normal and not personal.
  [Asking first](#features-ask-first) saves you the work.
- The studio pays sellers real USDC on Base. A mistake on a [money path](#money-paths) can cost
  someone money, so that code gets the strictest review.

| You want to | Start with |
| --- | --- |
| Fix a bug, a typo or a docs error | A PR with [evidence](#evidence). No issue needed first |
| Add a feature or change behaviour | A [feature request](https://github.com/owklama/antseed-studio/issues/new?template=feature_request.md), before you build |
| Report a security problem or funds at risk | A [private report](SECURITY.md). Never a public issue or PR |

## Development Setup

1. **Prerequisites:** Node.js 22 (`.nvmrc` included; 20.19 or later also works) and [pnpm](https://pnpm.io) 10
2. **Clone and install:**
   ```bash
   git clone https://github.com/owklama/antseed-studio.git
   cd antseed-studio
   pnpm install
   ```
   Installing also sets up the git hooks (see [Git Hooks](#git-hooks)).
3. **Start the dev server:**
   ```bash
   pnpm dev
   ```
   The studio opens on a sample project. No wallet is needed to look around.
4. **Optional, for real prices and paid edits:** run the local relay next to the dev server.
   ```bash
   pnpm relay:install   # once
   pnpm relay           # leave it running; the first seller list takes a minute or two
   ```
   Paid actions need a browser wallet on Base with a little USDC and ETH. You never need to spend
   money to contribute: the tests run against a pretend relay, wallet and seller.

## Project Structure

```
src/
├── lib/              # Small helpers with no dependencies of their own
├── network/          # Offers and quotes, funding steps, requests and downloads
├── media/            # Reading and rewriting video files in the browser
├── library/          # The asset library (IndexedDB, with an in-memory version for tests)
├── studio/           # The data model, the store, pure timeline logic
├── live/             # The editor's side of the network: wallet, deposit, quotes, the running edit
├── create/           # The Image and Video pages' logic
├── check/            # The command-line check of a seller
├── app/              # Pages and the address bar, wiring between pages
├── ui/               # Shared buttons, dialog, segmented control, and the hooks behind them
└── components/       # One folder per region: chrome, home, create, tools, viewer, timeline, assets
e2e/                  # Browser tests (Playwright) against a pretend relay
relay/                # The local Antseed relay, kept apart because it needs native modules
```

The folders are listed from the lowest layer to the highest, and a folder imports
only from folders listed before it: the logic folders (`lib` to `check`) never import from `ui` or `components`,
and each may import only from the folders named for it in `src/layering.test.ts`,
which fails when a new import breaks the rule. The regions under `components/`
never call each other. They share state through `src/studio/store.ts`.
[STATUS.md](STATUS.md) says where things stand.

## Commands

| Command          | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `pnpm dev`       | Start the dev server                                     |
| `pnpm local`     | Install everything, then run the dev server and relay    |
| `pnpm typecheck` | Type check                                               |
| `pnpm lint`      | Run oxlint                                               |
| `pnpm test`      | Run unit tests (Vitest)                                  |
| `pnpm test:e2e`  | Run browser tests (Playwright); costs nothing            |
| `pnpm build`     | Type check and production build                          |
| `pnpm test:scripts` | Test the PR guard                                     |

Before the first browser test run: `pnpm exec playwright install chromium`.

## Git Hooks

[Husky](https://typicode.github.io/husky/) installs two hooks on `pnpm install`:

- **pre-commit:** oxlint on the staged files (through lint-staged), then a type check. About two
  seconds.
- **pre-push:** unit tests, then the build. About fifteen seconds.

The browser tests are not in a hook because they take longer. Run them yourself when you change a
page or a flow. CI runs the same checks as the hooks on every push and pull request to `main` and
`dev`.

## Code Conventions

- **TypeScript** for all code
- **Tailwind CSS** for styling
- **lucide-react** for icons
- **Tests next to the code** as `*.test.ts`. Logic lives in plain functions and stores so it can
  be tested without a browser.
- **Say what is known.** Comments and docs state where a number comes from and what has and has
  not been tried in a real browser or for real money.
- **Money rules.** See [Money paths](#money-paths).

## Features: Ask First

**For a new feature or a change in behaviour, open a feature request and describe the problem
before you build. Bug fixes, docs and tests need no issue: open the PR with
[evidence](#evidence).**

A change is a feature or behaviour change if, after it, the studio does something new or does
something different on purpose. That includes a change that:

- adds something a person could not do before: a page, a tool, a control, a setting, a model or
  seller integration, an MCP tool;
- changes what existing behaviour does: defaults, prices shown, limits, which seller is picked,
  file formats;
- removes or renames something people rely on;
- adds a dependency;
- restructures code beyond what a fix needs: refactors, rewrites, renames, reformatting.

No issue needed first:

- a bug fix: the studio crashes, shows an error, is clearly broken, or does something its docs say
  it should not;
- docs, typos and comments;
- tests.

If a change fits both lists, treat it as a feature. A yes is a reply from the maintainer that
agrees to the change; a label or a thumbs-up is not. If the reply names a scope, build only that.

## Money Paths

The rules are the same here as everywhere, with two that are stricter:

- A bug fix here must include a test that fails before the fix. There are no exceptions.
- Say in the PR that your change touches a money path, and expect to be asked for more tests.

Any change to how funds, keys, signatures, deposits, prices, quotes or spending limits are handled
is a money-path change, wherever the file is. So is a change to the versions of the packages that
code depends on (`@antseed/*`, `ethers`, `viem`, `wagmi`, `@rainbow-me/rainbowkit`). The list
below is a minimum, not the full set:

- `src/network/`: offers and quotes, funding, the buyer key, paid requests.
- `src/live/`: the wallet, the deposit, quotes and the limits of a real edit (`limits.ts`).
- `src/create/`: the paid Image and Video requests.
- The wallet and funding windows in `src/components/chrome/`, and any button that states a price.
- `src/app/contentSecurityPolicy.ts`.
- `mcp/src/`: the agent's key, its budget, funding and paid jobs.
- `relay/`: the relay's pinned versions.

The standing money rules: nothing may spend without a button that states its exact price, a
request that might have been paid for is never sent twice, and tests never reach a real wallet,
chain or seller.

## Evidence

"Tests pass" or a ticked checkbox alone is not evidence. Show what you ran and what it printed.

- **Bug fix:** add a test that fails without the fix and passes with it. Name the test in the PR,
  and paste its failing output (before the fix) and its passing output (after). The test's name
  must appear in the output you paste.
- **UI bug fix:** the test, and before and after screenshots.
- **Other UI change:** before and after screenshots. Add a short recording when motion or timing
  matters.
- **Feature:** tests for the new behaviour, and the commands you ran.
- **No test possible:** say why, and what you checked by hand. The maintainer decides whether the
  PR can go in without one. On a [money path](#money-paths), it can't.
- Say what you could not check, and whether anything was tried for real money.
- Hide wallet addresses, balances, keys and transaction hashes in screenshots and logs.
- Put long output in a `<details>` block.
- If CI fails for a reason unrelated to your change, say so in the PR. Do not fix it in the same
  PR.

## Pull Requests

1. Fork the repo and create a branch from `main`.
2. Fix one problem per PR. Put unrelated cleanup, formatting or a second fix in its own PR.
3. Make sure the checks pass: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
4. Fill in the [PR template](../.github/PULL_REQUEST_TEMPLATE.md), including its Evidence section.
5. Read your whole diff before you open the PR. You are responsible for it, including any code a
   tool wrote for you.

Work done with the help of an AI tool is welcome. It is judged on the problem, the scope and the
evidence, like any other.

A PR that misses a rule may be closed with a link to the rule. Fix the gap and ask for another
look.

### Checks That Protect the Repository

- **PR guard.** Every PR's diff is read by `scripts/pr-guard.mjs` for signs of a supply-chain
  attack. It fails on invisible or bidirectional Unicode characters and on packages that come
  from anywhere but the npm registry. From outside contributors it also fails on a script that
  runs on install (`preinstall`, `install`, `postinstall`, `prepare`), on a changed list of
  packages allowed to build on install, and on a new `.npmrc` or pnpmfile. If your change truly
  needs one of these, ask in an issue first.
- **Code owners.** Changes to CI, agent instructions, dependencies, scripts and the money paths
  need the maintainer's review ([CODEOWNERS](../.github/CODEOWNERS)).
- **Pinned actions.** Workflows name each action by commit, with its version in a comment.

## Reporting Bugs

Use the [bug report template](https://github.com/owklama/antseed-studio/issues/new?template=bug_report.md) and include:

- Steps to reproduce
- Expected vs actual behavior
- Browser, wallet and OS
- Whether money moved

## Security

See [SECURITY.md](SECURITY.md) for reporting vulnerabilities. Never post a private key, a seed
phrase or the studio's buyer key in an issue.

## Code of Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions are licensed under the [GNU General Public License v3.0](../LICENSE).

The Antseed brand assets (`public/brand/`, `public/favicon.svg`, `public/demo/`) are not covered
by that licence. See the [README](../README.md#tab-license).
