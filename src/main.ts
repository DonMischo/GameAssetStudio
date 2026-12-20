import './style.css';
import { App } from './app/app';
import { detectLang, setLang } from './i18n';

const root = document.getElementById('root')!;
try {
  await setLang(detectLang(), false);
  new App(root);
} catch (e: any) {
  root.innerHTML = `<pre style="color:#ff8aa5;padding:24px;white-space:pre-wrap">Sparkwright could not start.\n\n${e?.stack ?? e}</pre>`;
  console.error(e);
}
