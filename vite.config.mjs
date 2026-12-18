import {compactCampaign} from "./scripts/pack-orders.mjs";

// Use the same built files at the site root or in a directory mount.
export default ({mode}) => ({
  base: './',
  define: {__INKFOLD_YANDEX__: JSON.stringify(mode === 'yandex-preview')},
  plugins: [compactCampaign(), ...(mode === 'yandex-preview' ? [{
    name: 'inkfold-yandex-preview-entry',
    apply: 'build',
    transformIndexHtml(html) {
      if (!html.includes('<body><main>')) throw new Error('Yandex preview requires the standalone main entry');
      return html.replace('<body><main>', '<body><p id="yandex-stage-status" role="status" style="margin:1rem;font:inherit"><span>Подключаем Яндекс Игры…</span> <a href="" hidden>Обновить</a></p><main inert>');
    },
  }] : [])],
});