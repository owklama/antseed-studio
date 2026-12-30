/** The page the seller check runs in (`scripts/check.html`). It shows nothing: `scripts/check-sellers.mjs` drives it. */
import { runSellerCheck, type CheckLine, type CheckOptions } from './run.ts'

declare global {
  interface Window {
    runSellerCheck(options: CheckOptions): ReturnType<typeof runSellerCheck>
    /** Put on the page by the script, to print each line as it is known. */
    reportLine?(line: CheckLine): void
  }
}

window.runSellerCheck = (options) => runSellerCheck(options, (line) => window.reportLine?.(line))
