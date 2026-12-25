import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './styles.css'
import { PartnerCheckout } from './PartnerCheckout.js'

const root = document.getElementById('root')
if (!root) throw new Error('Missing partner checkout root element.')

createRoot(root).render(
  <StrictMode>
    <PartnerCheckout />
  </StrictMode>,
)
