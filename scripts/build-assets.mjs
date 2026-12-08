import fs from 'node:fs';
import { execSync } from 'node:child_process';

execSync('npx --yes esbuild public/app.js --minify --target=es2020 --outfile=public/app.min.js', {
  stdio: 'inherit',
});
execSync('npx --yes esbuild public/styles.css --minify --outfile=public/styles.min.css', {
  stdio: 'inherit',
});

const css = fs.readFileSync('public/styles.min.css', 'utf8').trim();
const html = fs.readFileSync('public/index.html', 'utf8');
const updated = html.replace(
  /<style id="critical-css">[\s\S]*?<\/style>/,
  `<style id="critical-css">${css}</style>`
);

fs.writeFileSync('public/index.html', updated, 'utf8');
fs.unlinkSync('public/styles.min.css');

console.log(
  `Build concluído -> app.min.js: ${(fs.statSync('public/app.min.js').size / 1024).toFixed(1)} KB | index.html (com CSS inline): ${(fs.statSync('public/index.html').size / 1024).toFixed(1)} KB`
);
