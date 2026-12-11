import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ThemeProvider } from './design-system/theme';
import { ExperienceProvider } from './feedback/ExperienceProvider';
import './design-system/tailwind.css';
import './design-system/tokens.css';
import './styles.css';
import './design-system/density.css';
import { captureScreenFailures, reactFailureOptions } from './failures';

captureScreenFailures();

createRoot(document.getElementById('root')!,reactFailureOptions).render(
  <StrictMode><ThemeProvider><ExperienceProvider><App /></ExperienceProvider></ThemeProvider></StrictMode>,
);
