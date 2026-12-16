import React from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import { startAppearance } from './services/appearance'
import './styles.css'
import './settings.css'
import { App } from './App'

document.documentElement.dataset.platform = window.desktop?.platform ?? 'web'
startAppearance()
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user"><App /></MotionConfig>
  </React.StrictMode>,
)
