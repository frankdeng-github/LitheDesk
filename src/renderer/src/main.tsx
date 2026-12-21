import './styles/tokens.css'
import './features/shell/shell.css'
import './features/workspace/workspace.css'
import './features/editor/editor.css'
import './features/document/document.css'
import './features/update/update.css'
import './features/ai/ai.css'
import './features/references/references.css'
import './features/export/export.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const rootElement = document.getElementById('root')
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}
