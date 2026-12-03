import { createApp } from 'vue';
import App from './App.vue';
import { applyTheme, getConfig } from './config';
import { applyLang, initLang, normalizeLang } from './i18n';
import { initMode } from './mode';
import './styles.css';

const cfg = getConfig();
initLang(cfg.lang, cfg.langLocked);
initMode(cfg.mode, cfg.modeLocked);
applyTheme(cfg);
// Un thème qui a son propre sélecteur de langue (le PIV d'un système de design, par exemple) la change par cet événement :
// window.dispatchEvent(new CustomEvent('openapigui:setlang', { detail: 'en' })). Ignoré quand le serveur impose la langue.
window.addEventListener('openapigui:setlang', (e) => {
  const l = normalizeLang((e as CustomEvent).detail);
  if (l && !cfg.langLocked) applyLang(l);
});
createApp(App, { cfg }).mount('#root');
