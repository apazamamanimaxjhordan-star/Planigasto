// Lo mínimo para que la app se vea bien en un teléfono. Si alguien quita una de estas piezas,
// la prueba falla. La revisión visual completa (página por página) está en revisar-movil.js.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../public/css/styles.css", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");

// Reglas que están dentro de @media (max-width: 860px), el tamaño teléfono.
const bloquesMovil = [...css.matchAll(/@media \(max-width: 860px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");

test("la página se adapta al ancho del teléfono y respeta la muesca", () => {
  assert.match(html, /name="viewport"[^>]*width=device-width/);
  assert.match(html, /viewport-fit=cover/);
});

test("en el teléfono la barra superior no queda como una columna al lado del contenido", () => {
  assert.match(bloquesMovil, /\.app-shell \{ flex-direction: column; \}/);
});

test("hay barra de pestañas abajo, visible solo en el teléfono", () => {
  assert.match(html, /id="tabbar"/);
  assert.match(app, /getElementById\("tabbar"\)/);
  assert.match(css, /\.tabbar \{ display: none; \}/);
  assert.match(bloquesMovil, /\.tabbar \{\s*display: grid;/);
  assert.match(bloquesMovil, /env\(safe-area-inset-bottom\)/);
});

test("los campos tienen 16px en el teléfono para que el iPhone no haga zoom", () => {
  assert.match(bloquesMovil, /\.input, select\.input, textarea\.input[^{]*\{ font-size: 16px; \}/);
});

test("nada puede ensanchar la página en el teléfono", () => {
  assert.match(bloquesMovil, /min-width: 0; max-width: 100%;/);
  assert.match(bloquesMovil, /\.chart-box canvas \{ max-width: 100% !important; \}/);
});

test("el vidrio tiene respaldo para navegadores sin desenfoque", () => {
  assert.match(css, /backdrop-filter: var\(--vidrio-blur\)/);
  assert.match(css, /@supports not \(\(backdrop-filter/);
});
