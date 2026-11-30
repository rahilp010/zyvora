import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ToastBar';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ToastProvider>
      <ErrorBoundary fallbackTitle="ZYVORA encountered an unexpected workspace error">
        <App />
      </ErrorBoundary>
    </ToastProvider>
  </React.StrictMode>,
);
