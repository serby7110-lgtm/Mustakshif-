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
import {
  clearHookErrorReloadAttempt,
  clearLazyReloadGuard,
  hasErrorBoundaryTriggeredInSession,
  registerReactInstance,
} from './utils/cacheRecovery';

registerReactInstance(React);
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
  if (report.hasErrors || report.hasWarnings) {
    console.warn('[Mustakshif Content Validator]', {
      hasErrors: report.hasErrors,
      hasWarnings: report.hasWarnings,
      summary: report.summary,
      duplicateEntityIds: report.duplicateEntityIds,
      redirectCollisions: report.redirectCollisions,
      duplicateNameAliases: report.duplicateNameAliases,
      duplicateImages: report.duplicateImages,
      missingImageFiles: report.missingImageFiles,
      missingFullImageFilesCount: report.missingFullImageFiles.length,
      missingStoryEntityIds: report.missingStoryEntityIds,
      missingTranslationKeys: report.missingTranslationKeys,
      nearIdenticalTexts: report.nearIdenticalTexts,
      unreplacedKeys: report.unreplacedKeys,
      glossaryMismatches: report.glossaryMismatches,
      storyTranslationWarnings: report.storyTranslationWarnings,
      duplicateStorySections: report.duplicateStorySections,
      entitiesWithoutImage: report.entitiesWithoutImage.map((e) => e.id),
    });
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => {
      if (!hasErrorBoundaryTriggeredInSession()) {
        clearHookErrorReloadAttempt();
        clearLazyReloadGuard();
      }
    }, 5000);
  }
}
