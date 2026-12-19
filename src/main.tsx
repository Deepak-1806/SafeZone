import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { classifyMapsErrorMessage, dispatchMapsError } from './lib/mapsErrors.ts';
import './index.css';

// Register global Google Maps auth/billing/quota listeners before React mounts
// so Maps errors stay cleanly classified and separated from device GPS permission errors.
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  dispatchMapsError('api_key');
};

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  originalConsoleError.apply(console, args);
  const message = args.map((item) => (item instanceof Error ? `${item.name}: ${item.message}` : String(item))).join(' ');
  const kind = classifyMapsErrorMessage(message);
  if (kind !== 'none') {
    dispatchMapsError(kind);
  }
};

createRoot(document.getElementById('root')!).render(<App />);
