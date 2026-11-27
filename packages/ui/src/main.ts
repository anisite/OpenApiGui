import { createApp } from 'vue';
import App from './App.vue';
import { applyTheme, getConfig } from './config';
import './styles.css';

const cfg = getConfig();
applyTheme(cfg);
createApp(App, { cfg }).mount('#root');
