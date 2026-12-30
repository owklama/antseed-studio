/**
 * The wallet providers of the editor, mounted once around the whole app:
 * wagmi (the wallet connection), React Query (wagmi needs it) and RainbowKit
 * (the wallet list). The connect window
 * itself is the studio's own (src/components/chrome/ConnectWindow.tsx); any
 * region opens it with `useUi.requestConnect` and reads the account from
 * `useLive`.
 * The proof page does not mount this.
 */
import { RainbowKitProvider, darkTheme, type Theme } from '@rainbow-me/rainbowkit'
import '@rainbow-me/rainbowkit/styles.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { WagmiProvider } from 'wagmi'
import { base } from 'wagmi/chains'
import { APP_NAME, wagmiConfig } from './wagmi.ts'

const queryClient = new QueryClient()

/** RainbowKit's dark theme in the studio's colours: the green accent with dark text on it, the studio's panels and its 12px controls. */
const theme: Theme = (() => {
  const dark = darkTheme({ accentColor: '#3dffa2', accentColorForeground: '#04140c', borderRadius: 'medium', fontStack: 'system', overlayBlur: 'small' })
  return {
    ...dark,
    colors: { ...dark.colors, modalBackground: '#131415', modalBorder: '#2a2b2d', profileForeground: '#131415', connectButtonBackground: '#1d1e21' },
    fonts: { body: "'Inter Variable', ui-sans-serif, system-ui, sans-serif" },
  }
})()

export function LiveProviders({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={theme} initialChain={base} modalSize="compact" appInfo={{ appName: APP_NAME }}>
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
