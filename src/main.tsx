import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initAudio } from './audio/sfx';
import { unlockMusic } from './audio/music';
import { loadRecordings, unlockVoice } from './audio/voice';

void loadRecordings();

// The CD's UI art (public/ui) as CSS variables, so styles.css can use it under any base path.
{
  const art: Record<string, string> = {
    '--ui-panel': 'panel.webp', '--ui-btn-gold': 'btn-gold.webp', '--ui-btn-gold-down': 'btn-gold-down.webp',
    '--ui-btn-dark': 'btn-dark.webp', '--ui-btn-dark-down': 'btn-dark-down.webp', '--ui-header': 'header.webp', '--ui-back': 'back.webp',
    '--bg-kennel': 'bg/kennel.webp', '--bg-card': 'bg/card.webp', '--bg-results': 'bg/results.webp', '--bg-channel': 'bg/channel.webp',
  };
  // Absolute URLs: a relative url() in a variable resolves against the stylesheet, not the page.
  const abs = (path: string) => `url("${new URL(import.meta.env.BASE_URL + path, location.href).href}")`;
  const root = document.documentElement.style;
  for (const [k, file] of Object.entries(art)) root.setProperty(k, abs(`ui/${file}`));
  root.setProperty('--bg-club', abs('menu/bg.webp'));
}

// Browsers (iOS especially) only allow sound after the first tap: unlock everything then.
let unlocked = false;
const unlock = () => {
  initAudio();
  unlockMusic();
  if (!unlocked) {
    unlocked = true;
    unlockVoice();
  }
};
window.addEventListener('pointerdown', unlock, { passive: true });
window.addEventListener('keydown', unlock);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  });
}
