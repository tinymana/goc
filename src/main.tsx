import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initAudio } from './audio/sfx';
import { unlockMusic } from './audio/music';
import { loadRecordings, unlockVoice } from './audio/voice';

void loadRecordings();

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
