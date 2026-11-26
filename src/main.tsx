import React from 'react';
import {createRoot} from 'react-dom/client';
import { initErrorLogger } from './logger';
import './i18n';
import App from './App.tsx';
import './index.css';
import './index.tsx';
import { getAllEntries } from './data/seed';
import { getAllCivilizations } from './data/civTypes';
import { DEEP_STORIES } from './data/storyTypes';
import { validateEntitiesAndContent } from './content/entityValidation';

console.log('[Mustakshif] React.version:', React.version);
initErrorLogger();

if (import.meta.env?.DEV) {
  const report = validateEntitiesAndContent();
  console.log(
    `%c[Mustakshif Dev Summary]\n` +
      `- Total myths: ${getAllEntries().length}\n` +
      `- Total civilizations: ${getAllCivilizations().length}\n` +
      `- Total deep stories: ${Object.keys(DEEP_STORIES).length}\n` +
      `- Entity registry: ${report.summary.totalEntities} entities, ${report.summary.totalStoriesChecked} stories checked`,
    'color: #0E5C4D; font-weight: bold;'
  );
  if (report.hasErrors || report.entitiesWithoutImage.length > 0) {
    console.warn('[Mustakshif Entity Validation]', report);
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
