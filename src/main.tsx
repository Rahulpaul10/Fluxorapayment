/*
 *  ███████╗████████╗██╗   ██╗██████╗ ██╗ ██████╗
 *  ██╔════╝╚══██╔══╝██║   ██║██╔══██╗██║██╔═══██╗
 *  ███████╗   ██║   ██║   ██║██║  ██║██║██║   ██║
 *  ╚════██║   ██║   ██║   ██║██║  ██║██║██║   ██║
 *  ███████║   ██║   ╚██████╔╝██████╔╝██║╚██████╔╝
 *  ╚══════╝   ╚═╝    ╚═════╝ ╚═════╝ ╚═╝ ╚═════╝
 *
 *  Built with Arc Studio
 *  https://studio.arc.io
 */

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConnectKitProvider } from 'connectkit'
import { Toaster } from 'sonner'
import './index.css'

/**
 * Studio preview tooling (request tracing and console capture) patches window.fetch and the wallet provider so the
 * Arc Studio panels can show traffic. It is loaded ONLY when the app runs inside the Studio preview iframe, before
 * the app code, and never on a deployed site such as Netlify.
 */
const inStudioPreview = window.parent !== window

async function bootstrap() {
  if (inStudioPreview) {
    await import('./tracing')
    await import('./console-capture')
  }
  const [{ config, queryRetry, queryRetryDelay }, { installShareSync }, { default: App }] = await Promise.all([
    import('./config/wallet'),
    import('./lib/share'),
    import('./App'),
  ])
  installShareSync()
  const { readAutoReconnect } = await import('./lib/preferences')

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: queryRetry, retryDelay: queryRetryDelay, refetchOnWindowFocus: false, staleTime: 10_000 },
    },
  })

  createRoot(document.getElementById('root') as HTMLElement).render(
    <StrictMode>
      <WagmiProvider config={config} reconnectOnMount={readAutoReconnect()}>
        <QueryClientProvider client={queryClient}>
          <ConnectKitProvider
            theme="midnight"
            customTheme={{
              '--ck-font-family': "'DM Sans', sans-serif",
              '--ck-accent-color': '#8257FF',
              '--ck-accent-text-color': '#ffffff',
              '--ck-body-background': '#141A2E',
              '--ck-border-radius': '22px',
              '--ck-overlay-backdrop-filter': 'blur(10px)',
              '--ck-overlay-background': 'rgba(6, 9, 22, 0.72)',
            }}
          >
            <App />
            <Toaster position="top-center" theme="dark" />
          </ConnectKitProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </StrictMode>,
  )
}

void bootstrap()
