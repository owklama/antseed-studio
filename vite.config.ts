import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { appForwarder, appPort } from './src/app/appForwarder.ts'
import { CSP_HEADER_ONLY, DEFAULT_RELAY_URL, contentSecurityPolicy } from './src/app/contentSecurityPolicy.ts'

/** Writes the content security policy into the built `index.html`. The development server is left without one: hot reload needs inline script. */
function cspMeta(policy: string): Plugin {
  return {
    name: 'antseed-studio:csp',
    apply: 'build',
    // After the charset line, which has to stay within the file's first bytes.
    transformIndexHtml: (html) => html.replace(/(<meta charset="[^"]*" ?\/?>)/i, `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
  }
}

/**
 * Forwards `/antseed-app/*` to the Antseed app on this computer, so the page's
 * call is a same-origin one (see `src/network/appBuyer.ts`). What is let
 * through, and what the page is told when the app is not there, is in
 * `src/app/appForwarder.ts`. Only this development and preview server has
 * the path; a hosted build does not.
 */
function antseedApp(port: number): Plugin {
  const handle = appForwarder(port)
  // Put ahead of everything the server does itself. Its cross-origin step comes first otherwise, and answers a preflight from any page on this computer with permission before the forwarder is asked.
  const first = (server: { middlewares: { stack: { route: string; handle: unknown }[] } }) => void server.middlewares.stack.unshift({ route: '/antseed-app', handle })
  return { name: 'antseed-studio:antseed-app', configureServer: first, configurePreviewServer: first }
}

export default defineConfig(({ mode }) => {
  // The relay the build will talk to is the one the policy lets it reach.
  const policy = contentSecurityPolicy(loadEnv(mode, process.cwd(), 'VITE_').VITE_RELAY_URL || DEFAULT_RELAY_URL)
  return {
    // The Antseed app's buyer port is the usual 8377 unless `ANTSEED_APP_PORT` names another.
    plugins: [react(), tailwindcss(), cspMeta(policy), antseedApp(appPort(process.env.ANTSEED_APP_PORT))],
    // The development server is the one place the Antseed app's deposit can be spent from, so no other page may show the studio inside a frame and steer clicks onto it.
    server: { headers: { 'X-Frame-Options': 'DENY' } },
    // `pnpm preview` serves the build the way a host should: the same policy as a header, plus the parts only a header can carry.
    preview: {
      headers: {
        'Content-Security-Policy': `${policy}; ${CSP_HEADER_ONLY}`,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    },
    // The production build holds the studio alone: index.html is its only page.
    test: { include: ['src/**/*.test.ts'] },
  }
})
