import { initUI } from './ui.js';
import { loadContent } from './data.js';
import { overrides, headerAuth } from './content.js';
import { memberPages } from './pages.js';
import { consent, languages, freeButton } from './extras.js';
import { upgradeEmbeds } from './player.js';
const start = () => { initUI(); loadContent(); overrides().finally(upgradeEmbeds); headerAuth(); memberPages(); languages(); consent(); freeButton(); };
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
