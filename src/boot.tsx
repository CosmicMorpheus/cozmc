/* The app itself. src/main.tsx starts it once any move to a new address is dealt with. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { WalletProvider } from '@txnlab/use-wallet-react'
import { App } from './App'
import { ChainDataProvider } from './lib/data'
import { ToastProvider } from './components/ui'
import { MeProvider } from './components/Wallet'
import { ShareProvider } from './components/Share'
import { manager } from './lib/wallets'
import { Recovery } from './components/Recovery'
import { surviveTranslation } from './lib/translated'
import './styles.css'

// installable + offline arcade (production only: a dev service worker would cache Vite's modules)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* site works without it */ }) }
  document.readyState === 'complete' ? register() : addEventListener('load', register)     // this file may load after the page did
}

surviveTranslation()   // before React makes its first text

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Recovery area="site" whole>
    <WalletProvider manager={manager}>
      <ChainDataProvider>
        <ToastProvider>
          <MeProvider>
            <ShareProvider>
              <App />
            </ShareProvider>
          </MeProvider>
        </ToastProvider>
      </ChainDataProvider>
    </WalletProvider>
    </Recovery>
  </StrictMode>,
)
