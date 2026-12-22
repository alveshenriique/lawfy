import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { GoogleOAuthProvider } from '@react-oauth/google'
import { App } from './App'
import { ToasterTema } from './components/ui/ToasterTema'
import { AuthProvider } from './contexts/AuthProvider'
import { GOOGLE_CONFIG } from './config/google'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId={GOOGLE_CONFIG.clientId}>
      <BrowserRouter>
        <AuthProvider>
          <ToasterTema />
          <App />
        </AuthProvider>
      </BrowserRouter>
    </GoogleOAuthProvider>
  </React.StrictMode>,
)