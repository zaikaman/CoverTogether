import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './styles/tokens.css'
import './styles/app.css'
import './styles/revamp.css'
import { PaymentRuntimeProvider, resolvePaymentRuntime } from './lib/runtime.js'
import { AppRouter } from './router.js'

const runtime = resolvePaymentRuntime()
const root = document.getElementById('root')
if (!root) throw new Error('Missing app root')

createRoot(root).render(
  <StrictMode>
    <PaymentRuntimeProvider runtime={runtime}>
      <AppRouter />
    </PaymentRuntimeProvider>
  </StrictMode>,
)
