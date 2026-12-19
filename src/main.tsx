import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register global Google Maps auth/quota listeners before React mounts
// so API key/auth issues stay cleanly separated from quota and GPS permission errors.
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-auth-error'));
};

const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  originalConsoleError.apply(console, args);
  const message = args.map((item) => String(item)).join(' ');
  if (message.includes('OverQuotaMapError') || message.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  } else if (
    message.includes('InvalidKeyMapError') ||
    message.includes('RefererNotAllowedMapError') ||
    message.includes('ApiNotActivatedMapError') ||
    message.includes('BillingNotEnabledMapError')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-auth-error'));
  }
};

createRoot(document.getElementById('root')!).render(<App />);
