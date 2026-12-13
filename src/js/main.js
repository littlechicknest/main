import { initUI } from './ui.js';
import { loadContent } from './data.js';
import { overrides, headerAuth } from './content.js';
import { memberPages } from './pages.js';
import { consent, languages, freeButton, noInspect } from './extras.js';
import { upgradeEmbeds } from './player.js';
import { kidsGallery } from './flock.js';
import { header, getApp } from './nav.js';
noInspect(); // straight away, before the page finishes loading
const start = () => { header(); getApp(); initUI(); loadContent(); overrides().finally(upgradeEmbeds); headerAuth(); memberPages(); kidsGallery(); languages(); consent(); freeButton(); };
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
