import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppProviders } from './app/providers/AppProviders'
import { env } from './lib/env'

async function enableMockApi() {
  if (!env.VITE_USE_MOCK_API) return
  if (import.meta.env.PROD && !import.meta.env.VITE_ALLOW_MOCK_API_IN_PROD) {
    throw new Error(
      'Mock API is disabled in production builds. Unset VITE_USE_MOCK_API.',
    )
  }
  const { worker } = await import('./mocks/browser')
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true })
}

async function start() {
  await enableMockApi()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProviders>
        <App />
      </AppProviders>
    </StrictMode>,
  )
}

void start()
