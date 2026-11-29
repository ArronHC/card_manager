import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './styles/global.css'

// 原生端统一深色状态栏背景与白色系统图标，与极简深色卡包无缝衔接
if (Capacitor.isNativePlatform()) {
  void StatusBar.setBackgroundColor({ color: '#0b0b0f' }).catch(() => {})
  void StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
