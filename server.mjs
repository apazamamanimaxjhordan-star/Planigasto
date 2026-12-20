import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import iaHandler from "./netlify/functions/ia.mjs";
import preciosHandler from "./netlify/functions/precios.mjs";
import cercanosHandler from "./netlify/functions/cercanos.mjs";
import juliacaHandler from "./netlify/functions/juliaca.mjs";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(RAIZ, "public");

function cargarEnv() {
  const ruta = path.join(RAIZ, ".env");
  if (!fs.existsSync(ruta)) return;
  for (const linea of fs.readFileSync(ruta, "utf8").split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia || limpia.startsWith("#") || !limpia.includes("=")) continue;
    const idx = limpia.indexOf("=");
    const clave = limpia.slice(0, idx).trim();
    let valor = limpia.slice(idx + 1).trim();
    if (valor.length >= 2 && valor[0] === valor[valor.length - 1] && (valor[0] === '"' || valor[0] === "'")) {
      valor = valor.slice(1, -1);
    }
    if (clave && !process.env[clave]) process.env[clave] = valor;
  }
}

cargarEnv();

globalThis.Netlify = {
  env: {
    get: (nombre) => process.env[nombre],
    has: (nombre) => Object.prototype.hasOwnProperty.call(process.env, nombre),
  },
};

const API_RUTAS = {
  "/api/ia": iaHandler,
  "/api/precios": preciosHandler,
  "/api/cercanos": cercanosHandler,
  "/api/juliaca": juliacaHandler,
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

async function leerCuerpo(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function resolverArchivo(urlPathname) {
  let rel = decodeURIComponent(urlPathname.split("?")[0]);
  if (rel === "/") rel = "/index.html";
  if (rel === "/landing" || rel === "/landing/") rel = "/landing/index.html";
  const candidato = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!candidato.startsWith(PUBLIC_DIR)) return null;
  if (fs.existsSync(candidato) && fs.statSync(candidato).isFile()) return candidato;
  if (fs.existsSync(candidato) && fs.statSync(candidato).isDirectory()) {
    const idx = path.join(candidato, "index.html");
    if (fs.existsSync(idx)) return idx;
  }
  return path.join(PUBLIC_DIR, "index.html");
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const handler = API_RUTAS[urlObj.pathname];

    if (handler) {
      const cuerpo = req.method === "GET" || req.method === "HEAD" ? undefined : await leerCuerpo(req);
      const webReq = new Request(urlObj.href, {
        method: req.method,
        headers: req.headers,
        body: cuerpo,
      });
      const webRes = await handler(webReq, {});
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
      return;
    }

    const archivo = resolverArchivo(urlObj.pathname);
    if (!archivo || !fs.existsSync(archivo)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }
    const ext = path.extname(archivo).toLowerCase();
    res.writeHead(200, { "content-type": MIME[ext] || "application/octet-stream" });
    fs.createReadStream(archivo).pipe(res);
  } catch (err) {
    res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: err?.message || "Error interno" }));
  }
});

const port = Number(process.env.PORT || 8502);
server.listen(port, () => {
  console.log(`Planificador Web corriendo en http://localhost:${port}`);
});
