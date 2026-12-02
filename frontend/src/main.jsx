/**
 * main.jsx — Frontend Entry Point & Provider Composition
 * Loads modular CSS layers in cascade order (`tokens` -> `global` -> `header` ->
 * `suite` -> `landing` -> `dashboard` -> `buddy` -> `shell` -> `auth`) and mounts
 * `<App />` inside React Router, `ThemeProvider`, `LangProvider`, `AuthProvider`,
 * and `DataProvider`.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

// Modular stylesheets ordered from design tokens to base primitives and feature areas
import './styles/tokens.css';
import './styles/global.css';
import './styles/header.css';
import './styles/suite.css';
import './styles/landing.css';
import './styles/dashboard.css';
import './styles/buddy.css';
import './styles/shell.css';
import './styles/auth.css';

import { ThemeProvider } from './context/ThemeContext.jsx';
import { LangProvider } from './context/LangContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { DataProvider } from './context/DataContext.jsx';
import App from './App.jsx';

// Mount root application with routing, theme, language, toast, auth, and Supabase data contexts
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LangProvider>
        <ToastProvider>
          <AuthProvider>
            <ThemeProvider>
              <DataProvider>
                <App />
              </DataProvider>
            </ThemeProvider>
          </AuthProvider>
        </ToastProvider>
      </LangProvider>
    </BrowserRouter>
  </StrictMode>
);
