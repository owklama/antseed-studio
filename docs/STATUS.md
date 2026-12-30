# Status

State on 2026-12-25. The project is early: this page says what has been proven
with real money, what has only been checked by tests, and what is missing.

Checks: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.

## What works, and how sure we are

| Area | State |
|---|---|
| Paid video edit through the network | Proven once, by hand, on a development page: 5 s at 480p, 0.15925 USDC, delivered |
| Wallet popover | Seen live in a browser with a real deposit |
| Pay from the Antseed app's deposit | Built from the app's published code. Checked by tests and a pretend app; not yet run against a real Antseed app |
| Editor: Prompt, Relight, Change location | Wired to real sellers. No paid edit has gone through the editor itself yet |
| Editor: Move camera, Change angle, Upscale | Wired the same way, to the 402 only. Never run for money |
| Connect window, new layout | Seen in a headless browser with stand-in wallets. Not yet tried with a real wallet |
| Wallet popover, new layout | Built from the description. Only checked by tests; not yet seen in a browser |
| Image and Video pages | Wired. Not tried end to end in a browser |
| Video page modes | Create, Reference, Edit, Extend, Lip sync, Upscale: one tab for each kind of model sellers list, shown only while some seller has one (`VideoMode` in `src/network/generationOffers.ts`). Requests, quotes and the slots are checked by tests and headless screenshots with real files. No paid request has gone through any mode but Create's code path |
| Seller choice on the Image and Video pages | Built: a Seller chip (Image) or cell (Video) when more than one seller has the model. Only checked by tests |
| Image and Video page layout | Image: a wall of results three to a row, with the composer floating at the foot (`Dock.tsx`): prompt, settings as chips whose menus open upward, the priced button; it folds to one line when the wall is scrolled. Video: the composer in a left column and one stage, which shows a three-step introduction while empty. Only checked by tests and headless screenshots |
| Repeat check and draft offer on the Image and Video pages | A request already paid for in this browser (same model, words, settings and files) asks for a second click: once a visit for a picture, every time for a video (`requestMark` in `src/create/compose.ts`, remembered under `antseed-studio.made-requests`). The Video page offers the model's cheapest length and resolution as a draft. Only checked by tests |
| First download | Each page's code, and the video toolkit, is fetched when first needed (`src/app/pages.ts`). The first script is 1.83 MB (585 KB compressed), from 2.80 MB; what is left is mostly wallet and network code. Measured on a build, not on a hosted site |
| Assets, Home, navbar, menus | Built. Only checked by tests and typecheck |
| Clip cutting in the browser (`src/live/encode.ts`) | Run in headless Chromium on the 2 s test files: the cut came out exactly as planned, alone and with an earlier result under half of it (those frames were the result's). Not yet run on a real video in a person's browser |
| Result playback in step with the main video | Never confirmed in a real browser |

## Known gaps

- **The Video page's new modes rest on a few guesses**, each of which ends in a
  refused create that costs nothing if it is wrong: up to 4 reference pictures
  on a model whose limit is not known, and for the families that publish one
  (Seedance 2.0 and 2.5, MiniMax H3, HappyHorse, Gemini Omni Flash 1.1, Vidu
  Q4, Wan 2.7) the limit from open-generative-ai's model schemas, 4 to 30
  (`videoReferenceLimit` in `src/network/generationOffers.ts`; sellers list no
  limit, and whether a seller's upstream takes as many is not known); a model's needs read from its id where its seller
  lists neither inputs nor fields; an extension sent with the source's own
  length as `duration`, because the seller checks that for every model that
  takes a source video (how many seconds the model then adds is not known); a
  talking-picture model paid by its sound's length. A video is repacked as a
  plain MP4 without its sound before it is sent (`src/create/media.ts`). When
  an edit or an upscale comes back with no sound track and as long as what it
  was made from, the original's sound is copied onto it in the browser before
  it is stored (`restoreSound` in `src/media/sound.ts`: containers only,
  nothing re-encoded; the editor does it for every tool but Extend). Checked
  on real files in the tests and once in headless Chromium, never on a paid
  result: a result of another length, or one with its own sound, is kept as
  it came. No
  lip sync model was on Venice's public list on 2026-12-25; the mode appears
  when a seller lists a model that needs a sound file.
- **Paid pictures can be lost.** Sellers send a picture in one piece, and the
  browser connection drops above about 256 KB. The Image page caps sizes, asks
  for JPEG where it can and wants a second click on risky ones.
  Paid from the Antseed app there is no such limit (the app reaches sellers
  over TCP), so no second click is asked for there.
- Export to one joined file does not exist; each edit downloads separately.
- Home's "Free" badge is not connected (`freeFamilies` prop on `HomePage`).
- A live edit over earlier edits is cut from what the picture shows there:
  each stretch from the topmost delivered, visible edit, the rest from the
  original (`sourceSpans` in `src/live/stack.ts`, `frameRuns` in
  `sourcePlan.ts`). An earlier result is read at its own time, one to one, and
  holds its last picture if it is a few frames short. Hide an edit to work
  from the original under it. Not yet run for money.
- The painted area and the Upscale settings in the catalog are sample-only:
  painting is switched off with a wallet connected and `editRequest` sends
  neither, because the sellers' video models take no mask and no such
  settings.
- Timeline frames of a result are drawn in the result's own shape
  (`resultAspect` in `src/components/timeline/resultFrames.ts`). Seen in a
  headless browser with a stand-in 480 by 832 result on the 16:9 sample; not
  yet seen with a paid result. The viewer's playback of such a result was not
  looked at.
- WalletConnect needs `VITE_WALLETCONNECT_PROJECT_ID` (a free project id from
  cloud.reown.com, in `.env.local`). With it the connect window has a
  "Continue with WalletConnect" row that shows a QR code we draw ourselves.
  Without it the row is shown shut with setup steps while developing, and left
  out of a built site. The QR path has never completed a real connection, and
  the code view waits without a time limit if WalletConnect cannot be reached.
- The spending key is stored encrypted (`src/network/buyerKey.ts`): local
  storage holds the encrypted copy, IndexedDB a non-extractable key that opens
  it. A plain key from before is moved over on the next visit, same address.
  This guards the stored copy only; script running as the page can still use
  the key. Checked in Chromium by `e2e/buyer-key.spec.ts`; not yet tried in
  Safari or Firefox, or with a real deposit. Withdraw before clearing site data.
- A built site carries a content security policy
  (`src/app/contentSecurityPolicy.ts`, written into `index.html` by
  `vite.config.ts`; `pnpm preview` also sends it as a header). Checked in
  headless Chromium on the built site: every page loads, the connect window
  opens and the buyer key opens with no violation. Not yet tried under it: a
  real WalletConnect or Coinbase connection, the relay's WebSocket and a
  seller. The host must add `frame-ancestors 'none'` as a response header; a
  page cannot set that itself.
- There is no public relay. Whoever hosts the studio runs a relay next to it
  (see "Host it yourself" in the README). Nobody has done that yet, so whether
  a relay on a rented server finds sellers is not known.
- Files live in one browser. Storage across devices is not started.
