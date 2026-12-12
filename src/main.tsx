import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import './style.css'
import App from './App'
import { initialize } from './lib/store'

initialize()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
