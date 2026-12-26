import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { ToasterTema } from './components/ui/ToasterTema'
import { AuthProvider } from './contexts/AuthProvider'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToasterTema />
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)