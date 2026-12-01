import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ThemeProvider } from './design-system/theme';
import { ExperienceProvider } from './feedback/ExperienceProvider';
import './design-system/tailwind.css';
import './design-system/tokens.css';
import './styles.css';
import './design-system/density.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><ThemeProvider><ExperienceProvider><App /></ExperienceProvider></ThemeProvider></StrictMode>,
);
