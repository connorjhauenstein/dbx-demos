import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ResourceStatusIndicator, ResourceStatusProvider } from '@databricks/appkit-ui/react';
import './index.css';
import App from './App.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { ConfigGate } from './components/ConfigGate';
import { ThemeModeProvider } from './theme/ThemeMode';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <ThemeModeProvider>
        {() => (
          // Warehouse cold-start toast from AppKit; no-op when everything is ready.
          <ResourceStatusProvider>
            <ResourceStatusIndicator />
            <ConfigGate>
              <App />
            </ConfigGate>
          </ResourceStatusProvider>
        )}
      </ThemeModeProvider>
    </ErrorBoundary>
  </StrictMode>,
);
