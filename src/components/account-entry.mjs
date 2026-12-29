import { readFileSync } from 'node:fs';
import { languages } from '../i18n/translate.mjs';

// Reuse the header artwork at build time. An immediate redirect must not
// need a separate request or expose the page to remote images.
const logo = readFileSync(new URL('../../static/logo.svg', import.meta.url), 'utf8');
const mark = logo.match(/xlink:href="(data:image\/png;base64,[A-Za-z0-9+/]+=*)"/)?.[1];
if (!mark) throw new Error('Missing embedded Yaju logo');

// Account forms live exclusively on the panel. The fixed, script-free navigation
// starts a fresh GET without propagating a body, query string or fragment.
const actions = new Map([
  ['/login', 'Sign in'],
  ['/register', 'Create an account'],
]);

export const accountRoutes = [...actions.keys()];

// The imported header variants and CLI footer share /register for two actions.
// Correct only Sign in before translating the links and their labels.
export function fixSignInLinks(html) {
  return html.replace(/<a\b[^>]*\shref="\/register"[^>]*>(?=<span\b[^>]*>Sign in<\/span>)/g,
    tag => tag.replace('href="/register"', 'href="/login"').replace('target="_blank"', 'target="_self"'));
}

export function renderAccountEntry(route, language, translate) {
  if (!actions.has(route)) throw new Error('Invalid account route');
  // Only the build-time locale crosses origins. Do not copy incoming URL parameters.
  if (!languages.some(({ code }) => code === language.code)) throw new Error('Invalid account language');
  const destination = 'https://app.yajuas.com' + route + '?lang=' + language.code;
  const label = translate(actions.get(route)).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return `<!DOCTYPE html>
<html lang="${language.code}" dir="ltr">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0; url=${destination}">
<title>${label} | Yaju</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f0eee9;color:#1a1a1a;font:1rem system-ui,sans-serif;text-align:center}
h1{margin:0 auto 1.5rem}
img{display:block;width:110px;height:auto;margin:auto}
a{display:inline-block;color:white;background:#1a1a1a;padding:.85rem 1.5rem;border-radius:2rem}
a:focus-visible{outline:3px solid #3354be;outline-offset:4px}
</style>
</head>
<body>
<main><h1><img src="${mark}" width="293" height="96" alt="Yaju"></h1><a href="${destination}" rel="noreferrer">${label}</a></main>
</body>
</html>
`;
}
