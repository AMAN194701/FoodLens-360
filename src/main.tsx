import { LanguageProvider } from './features/i18n/LanguageProvider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import './styles.css';

// Prevent accidental value changes on number inputs when scrolling the page.
document.addEventListener('wheel', () => {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement && active.type === 'number') {
    active.blur();
  }
}, { passive: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <LanguageProvider><App /></LanguageProvider>
    </BrowserRouter>
  </StrictMode>,
);
