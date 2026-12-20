import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const FUENTE_SISAP = "https://www.agropuno.gob.pe/sisap-puno/";
const CABECERAS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PlanificadorGastos/2.0" };
const MESES = {
  ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6,
  JULIO: 7, AGOSTO: 8, SETIEMBRE: 9, SEPTIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12,
};

function parsearPrecio(texto) {
  const m = String(texto || "").match(/(\d+)\.+(\d+)/);
  return m ? Number(`${m[1]}.${m[2]}`) : null;
}

export async function interpretarBoletinPdf(uint8Bytes) {
  const doc = await getDocument({
    data: uint8Bytes,
    useWorkerFetch: false,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();

  const palabras = [];
  let textoCompleto = "";
  for (const item of tc.items) {
    const raw = String(item.str || "");
    if (!raw.trim()) continue;
    textoCompleto += `${raw} `;
    const itemX0 = item.transform[4];
    const itemTop = vp.height - item.transform[5];
    const itemW = Math.max(1, item.width || raw.length * 4);
    const totalLen = Math.max(1, raw.length);
    // Separa tokens contiguos como "Mayorista Minorista" o precios si vienen juntos.
    for (const match of raw.matchAll(/\S+/g)) {
      const tok = match[0];
      const idx = match.index || 0;
      const x0 = itemX0 + (idx / totalLen) * itemW;
      const x1 = itemX0 + ((idx + tok.length) / totalLen) * itemW;
      palabras.push({ text: tok, x0, x1, top: itemTop });
    }
  }

  const alto = palabras.reduce((m, w) => Math.max(m, w.top), 0);
  const rotulos = palabras.filter((w) => w.text === "Mayorista" || w.text === "Minorista");
  const precios = palabras.filter((w) => /\d\./.test(w.text) && parsearPrecio(w.text) !== null);
  const nombresW = palabras.filter(
    (w) =>
      !rotulos.includes(w) &&
      !precios.includes(w) &&
      w.text.length > 1 &&
      !w.text.startsWith("S/") &&
      !/\d/.test(w.text) &&
      w.top > 150 &&
      w.top < alto - 20 &&
      !(w.text === w.text.toUpperCase() && w.text.length >= 5),
  );

  const cx = (w) => (w.x0 + w.x1) / 2;
  const valor = new Map();
  const usados = new Set();
  for (const r of rotulos) {
    const cand = precios.filter(
      (p) => !usados.has(p) && p.top - r.top >= -3 && p.top - r.top <= 18 && Math.abs(cx(p) - cx(r)) < 42,
    );
    if (cand.length) {
      cand.sort((a, b) => Math.abs(cx(a) - cx(r)) + Math.abs(a.top - r.top) - (Math.abs(cx(b) - cx(r)) + Math.abs(b.top - r.top)));
      usados.add(cand[0]);
      valor.set(r, parsearPrecio(cand[0].text));
    }
  }

  const pares = [];
  const minoristas = rotulos.filter((r) => r.text === "Minorista");
  for (const may of rotulos.filter((r) => r.text === "Mayorista")) {
    const cand = minoristas.filter((m) => Math.abs(m.top - may.top) < 5 && m.x0 - may.x0 > 0 && m.x0 - may.x0 < 85);
    if (cand.length) {
      cand.sort((a, b) => a.x0 - may.x0 - (b.x0 - may.x0));
      const mi = cand[0];
      pares.push({ top: may.top, cx: (may.x0 + mi.x1) / 2, mayorista: valor.get(may) ?? null, minorista: valor.get(mi) ?? null });
    }
  }

  const bloques = [];
  const ordenW = [...nombresW].sort((a, b) => Math.round(a.top) - Math.round(b.top) || a.x0 - b.x0);
  for (const w of ordenW) {
    const encontrado = bloques.find((b) => Math.abs(b.top - w.top) < 4 && w.x0 - b.x1 >= -1 && w.x0 - b.x1 < 16);
    if (encontrado) {
      encontrado.texto += ` ${w.text}`;
      encontrado.x1 = w.x1;
    } else {
      bloques.push({ texto: w.text, top: w.top, x0: w.x0, x1: w.x1 });
    }
  }
  for (const b of bloques.filter((x) => x.texto.startsWith("("))) {
    const arriba = bloques.find(
      (a) => a !== b && b.top - a.top > 0 && b.top - a.top < 12 && (b.x0 + b.x1) / 2 > a.x0 - 5 && (b.x0 + b.x1) / 2 < a.x1 + 5,
    );
    if (arriba) {
      arriba.texto += ` ${b.texto}`;
      bloques.splice(bloques.indexOf(b), 1);
    }
  }

  const opciones = [];
  pares.forEach((par, i) => {
    bloques.forEach((b, j) => {
      const dy = b.top - par.top;
      if (dy > 15 && dy < 75) {
        opciones.push([Math.abs(par.cx - (b.x0 + b.x1) / 2) + 0.3 * dy, i, j]);
      }
    });
  });
  opciones.sort((a, b) => a[0] - b[0]);

  const filas = [];
  const paresOk = new Set();
  const bloquesOk = new Set();
  for (const [, i, j] of opciones) {
    if (paresOk.has(i) || bloquesOk.has(j)) continue;
    paresOk.add(i);
    bloquesOk.add(j);
    const par = pares[i];
    if (par.minorista || par.mayorista) {
      filas.push({
        producto: bloques[j].texto.replace(/\s+/g, " ").trim(),
        mayorista: par.mayorista,
        minorista: par.minorista,
      });
    }
  }

  let fecha = null;
  const mf = textoCompleto.toUpperCase().match(/ACTUALIZADO\s+HASTA\s+(\d{1,2})\s+DE\s+([A-ZÁÉÍÓÚ]+)\s+(\d{4})/);
  if (mf && MESES[mf[2]]) {
    fecha = `${String(Number(mf[1])).padStart(2, "0")}/${String(MESES[mf[2]]).padStart(2, "0")}/${mf[3]}`;
  }
  filas.sort((a, b) => a.producto.localeCompare(b.producto, "es"));
  return { fecha, filas };
}

function jsonResp(cuerpo, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default async () => {
  try {
    const r = await fetch(FUENTE_SISAP, { headers: CABECERAS, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const html = await r.text();
    const urls = [
      ...new Set([...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => m[1]).filter((u) => u.includes("/SISAP/"))),
    ];
    const errores = [];
    for (const url of urls.slice(0, 3)) {
      try {
        const pr = await fetch(url, { headers: CABECERAS, signal: AbortSignal.timeout(30000) });
        if (!pr.ok) throw new Error(`HTTP ${pr.status}`);
        const buf = new Uint8Array(await pr.arrayBuffer());
        const { fecha, filas } = await interpretarBoletinPdf(buf);
        if (filas.length >= 10) {
          return jsonResp({ fecha, url, filas });
        }
        errores.push(`${url}: solo ${filas.length} productos legibles`);
      } catch (e) {
        errores.push(`${url}: ${e?.message || e}`);
      }
    }
    return jsonResp({ error: errores.join("; ") || "No hay boletines publicados" }, 502);
  } catch (err) {
    return jsonResp({ error: err?.message || "No se pudo consultar el boletín SISAP." }, 502);
  }
};

export const config = { path: "/api/juliaca" };
