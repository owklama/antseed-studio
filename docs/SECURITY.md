# Security Policy

Antseed Studio runs in the browser and pays sellers on the Antseed network in USDC on Base. A
security bug here can cost someone money, so please report it privately.

## Reporting a Vulnerability

Use GitHub's private report form:
**[Report a vulnerability](https://github.com/owklama/antseed-studio/security/advisories/new)**

Do not open a public issue for anything that could be exploited.

If the form does not work for you, message the maintainer, [@owklama on X](https://x.com/owklama),
and ask for a private way to send the details. Do not post them in public.

Please include:

- A description of the vulnerability
- Steps to reproduce
- Potential impact, and whether funds can be moved, held or lost
- Suggested fix (if any)

We will acknowledge your report within 48 hours and aim to release a fix within 7 days for
critical issues.

If you have a fix, do not push it to a public fork or branch, and do not describe the problem in a
commit message or a branch name: those are already public. Attach the fix to the private report.

## Testing Rules

- Do not test against other people's funds.
- Do not test against live sellers with money you did not put there yourself.
- Use your own wallets and small amounts. The tests' pretend relay, wallet and seller
  (`pnpm test`, `pnpm test:e2e`) are the place for a proof of concept wherever they can show it.

## Supported Versions

The project is early and has no releases yet. Fixes land on `main`.

## Scope

- The studio web app (`src/`), including the network code in `src/network/` and `src/live/`
- The way this repository sets up and starts the local relay (`relay/`)
- The local MCP server (`mcp/`), which pays sellers for an agent within its limits
- Dependencies used directly by the studio

Reports we especially want:

- Any way to make the studio sign a payment or send a transaction without a button that states
  its exact price
- Any way to charge more than the price shown, or more than the 1.00 USDC limit on one edit
- Any way for a page, a seller's answer or a file to read the buyer key
- Any way for an agent, or for text an agent was given, to spend above the MCP server's limit for
  one job or one day, to change those limits, or to read the agent key
- Any way for a seller's answer or an opened file to run script in the page

## Out of Scope

- The Antseed network itself, its contracts, `@antseed/web-sdk`, `@antseed/node` and
  `@antseed/relay` (please report those to Antseed)
- Sellers, and the model providers behind them
- Wallets (MetaMask, Rabby, Coinbase Wallet, WalletConnect) and the Base network
- Issues in upstream dependencies (please report those to the respective maintainers)

## Security Considerations

Things to know before you put money in:

- **The buyer key is stored encrypted, and that has limits.** The key signs payments and holds no
  money: funds sit in the Antseed deposits contract under its address, and only the wallet that
  funded the deposit can withdraw. Local storage holds only an encrypted copy (AES-256-GCM). The
  key that encrypts it is made by the browser as non-extractable and kept in IndexedDB, so no
  script can read it out. This stops anything that reads stored data without running as the page:
  a copy of local storage, a storage dump, a tool that collects stored values. It does **not**
  stop script that runs as the page, or a malicious browser extension with access to the page:
  that script can ask the browser to decrypt, as the studio does, and the decrypted key is in the
  page's memory while a wallet is connected. Keep deposits small.
- **A content security policy keeps other script out.** The built studio runs only the script
  files it is served with: no inline script, no `eval`, no script from another host, no plugins.
  It is written into `index.html` at build time (`src/app/contentSecurityPolicy.ts`). It still
  lets the page connect to any `https:` or `wss:` host, because wallets need several and a seller
  may answer with a picture link on its own host, so it limits what can run, not where a script
  that did run could send data. Whoever hosts the studio should also send
  `Content-Security-Policy: frame-ancestors 'none'` as a response header, which a page cannot set
  for itself. The development server has no policy.
- **A key stored by an earlier version keeps working.** A plain key found in local storage is
  encrypted on the next visit and the plain copy removed. The buyer's address, and so the deposit,
  stays the same.
- **Clearing part of the site data can lose the key.** If IndexedDB is cleared and local storage is
  not, the encrypted key can no longer be opened; the studio then makes a new buyer and keeps the
  old address under `antseed-studio.buyer-key.unreadable`. The funding wallet can still withdraw
  that deposit from the contract.
- **Clearing site data removes the buyer key.** Withdraw what is left before you clear it.
- **In the studio, nothing is spent without a click.** Every paid action is a button that states
  its price. One edit is capped at 1.00 USDC.
- **An agent spends without a click, inside limits you set.** The MCP server (`mcp/`) pays from a
  deposit of its own: at most 1.00 USDC a job and 5.00 USDC a day unless you change them, and no
  tool can change them. A request is checked against the price a seller quotes before it is sent,
  and counted afterwards at what the agent's key signed for it when that is more: a seller can
  claim a signed amount whether or not it delivers. One video can still be signed for up to
  5.00 USDC by the payment code, so a video's limit rests on the quote check. Its signing key
  is a plain file that only your user can read (`~/.antseed-studio/agent-key`), not encrypted as
  the browser's is. A tool that is given a file path can send any picture, video or sound file
  your user can read to the seller it pays. Connect only an agent you trust, and keep its deposit small.
- **Funding is three wallet transactions**, each confirmed by you: `setOperator`, a USDC `approve`
  for the exact amount, and `deposit`.
- **The relay runs on your machine** (`127.0.0.1:8917`). It lists sellers and carries the first
  handshake; after that the browser talks to the seller directly. If you point the studio at
  another relay with `VITE_RELAY_URL`, you are trusting that relay's seller list.
- **Your files stay in this browser** (IndexedDB). The seconds of video you choose to edit, and
  the prompts and pictures you send, go to the seller you pay. Nothing else is uploaded.
- **There is no hosted backend.** The project has no server of its own and holds no user data.
