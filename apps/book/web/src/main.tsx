import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import './styles/index.css';
import './lib/i18n';
import { Providers } from './app/providers';
import { router } from './app/router';
import { capturePlanIntent } from './lib/planIntent';

capturePlanIntent();

// After a new release, a tab that is still open on the old version can no longer load its
// code-split files ("Failed to fetch dynamically imported module"), so buttons and pages that
// load on demand stop responding. Reload once to pick up the new version.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    const last = Number(sessionStorage.getItem('uxonic.reloaded') ?? 0);
    if (Date.now() - last < 30_000) return; // already tried: let the error screen offer a reload
    sessionStorage.setItem('uxonic.reloaded', String(Date.now()));
  } catch { /* storage blocked: still reload */ }
  // If this happened while moving to another page, open that page with the new version.
  const next = router.state.navigation.location;
  if (next) window.location.assign(next.pathname + next.search + next.hash);
  else window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
