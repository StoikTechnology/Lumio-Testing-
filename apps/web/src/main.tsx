import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Brand fonts, self hosted (no Google Fonts request); the latin files are preloaded by vite.config.ts.
// Inter: body. Sora: headings and headline figures (--font-display).
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/sora/wght.css'
import './styles/global.css'
import { Root } from './Root'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
