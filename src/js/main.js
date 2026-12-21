import { initUI } from './ui.js';
import { loadContent } from './data.js';
import { overrides, headerAuth } from './content.js';
import { startCard } from './card.js';
import { memberPages } from './pages.js';
import { consent, languages, freeButton, noInspect } from './extras.js';
import { upgradeEmbeds } from './player.js';
import { kidsGallery } from './flock.js';
import { header, getApp } from './nav.js';
import { rememberInvite, claimInvite } from './affiliate.js';
import { invitePage } from './invite.js';
rememberInvite();
noInspect(); // straight away, before the page finishes loading
const start = () => { if (window.LCN?.off) return; /* maintenance mode */ header(); getApp(); initUI(); startCard(); loadContent(); overrides().finally(upgradeEmbeds); headerAuth(); claimInvite(); memberPages(); invitePage(); kidsGallery(); languages(); consent(); freeButton(); };
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
