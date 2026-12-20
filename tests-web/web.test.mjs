import test from "node:test";
import assert from "node:assert/strict";

import * as an from "../public/js/analisis.js";
import * as jl from "../public/js/juliaca.js";
import iaHandler, {
  baseUrl,
  claveEntorno,
  endpointMensajes,
  extraerJson,
  normalizarHistorial,
  resolverClave,
  resolverModelo,
  tiempoLimiteMs,
} from "../netlify/functions/ia.mjs";
import { esElProducto, palabrasClave } from "../netlify/functions/precios.mjs";

const HOY = "2026-12-19";

test("interpretarLinea detecta monto, fecha, categoría y medio", () => {
  const casos = [
    ["almuerzo 15.50", 15.5, "Alimentación", "Efectivo", HOY],
    ["taxi 12 ayer con yape", 12.0, "Transporte", "Yape", "2026-12-18"],
    ["menú 10 plin", 10.0, "Alimentación", "Plin", HOY],
    ["polo 45 tarjeta de crédito", 45.0, "Ropa", "Tarjeta de crédito", HOY],
    ["pagué con tarjeta 30 farmacia", 30.0, "Salud", "Tarjeta de débito", HOY],
    ["arroz 2kg 7.80", 7.8, "Alimentación", "Efectivo", HOY],
    ["netflix 35 05/12", 35.0, "Entretenimiento", "Efectivo", "2026-12-05"],
  ];
  for (const [txt, monto, cat, medio, fecha] of casos) {
    const f = an.interpretarLinea(txt, HOY);
    assert.equal(f.monto, monto);
    assert.equal(f.categoria, cat);
    assert.equal(f.medio, medio);
    assert.equal(f.fecha, fecha);
    assert.equal(f.tipo, "Gasto");
  }
  const ing = an.interpretarLinea("sueldo 2500 transferencia", HOY);
  assert.deepEqual([ing.tipo, ing.categoria, ing.medio, ing.descripcion], ["Ingreso", "Salario", "Transferencia", "Sueldo"]);
  assert.equal(an.interpretarLinea("almuerzo", HOY), null);
});

test("totales, 50/30/20, proyección y datosEjemplo", () => {
  const df = [
    { id: 1, fecha: "2026-12-01", tipo: "Ingreso", categoria: "Salario", monto: 2000, descripcion: "Sueldo", medio: "Transferencia" },
    { id: 2, fecha: "2026-12-02", tipo: "Gasto", categoria: "Vivienda", monto: 700, descripcion: "Alquiler", medio: "Transferencia" },
    { id: 3, fecha: "2026-12-05", tipo: "Gasto", categoria: "Alimentación", monto: 300, descripcion: "Mercado", medio: "Yape" },
    { id: 4, fecha: "2026-12-10", tipo: "Gasto", categoria: "Entretenimiento", monto: 200, descripcion: "Cine", medio: "Tarjeta de crédito" },
  ];
  assert.deepEqual(an.totales(df), [2000, 1200, 800]);
  assert.deepEqual(an.desglose503020(df), { necesidades: 50, deseos: 10, ahorro: 40 });
  const p = an.proyeccionMes(df, "2026-12", "2026-12-10");
  assert.equal(p.diario, 50);
  assert.equal(p.proyectado, 1200 + 50 * 21);

  const ej = an.datosEjemplo(HOY);
  assert.ok(ej.movimientos.length > 20);
  assert.equal(ej.metas.length, 2);
});

test("renderMarkdown escapa HTML peligroso", () => {
  const html = an.renderMarkdown("**Hola** <script>alert(1)</script>\n- Uno");
  assert.ok(html.includes("<b>Hola</b>"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("filtro de productos VTEX y búsqueda SISAP", () => {
  const casos = [
    ["Leche Entera UHT GLORIA Caja 946ml", "leche", true],
    ["Trozos de Atún en Aceite BELL'S Lata 140g", "atún", true],
    ["Chocolate con Leche Sin Azúcares", "leche", false],
    ["Extractor de leche materna manual", "leche", false],
    ["Comida para Perros Canbo Adultos con arroz", "arroz", false],
  ];
  for (const [nombre, consulta, esp] of casos) {
    assert.equal(esElProducto(nombre, palabrasClave(consulta)), esp);
  }
  const sis = jl.buscarSisap("papas", [{ producto: "Papa Canchan", minorista: 4.2 }, { producto: "Arroz Extra", minorista: 5.2 }]);
  assert.equal(sis[0].producto, "Papa Canchan");
});

test("configuración y endpoints de netlify/functions/ia.mjs", async () => {
  const prev = { ...process.env };
  try {
    delete process.env.RAIZ_MOCK_AI;
    delete process.env.RAIZ_ANTHROPIC_BASE_URL;
    delete process.env.ANTHROPIC_BASE_URL;
    delete process.env.RAIZ_TIEMPO_LIMITE_MS;
    process.env.ANTHROPIC_API_KEY = "sk-test-env";

    assert.equal(claveEntorno(), "sk-test-env");
    assert.equal(baseUrl(), "https://gpt.teamsoclo.site");
    assert.equal(endpointMensajes(), "https://gpt.teamsoclo.site/v1/messages");
    assert.equal(tiempoLimiteMs(), 90000);
    assert.equal(resolverModelo("gemini-2.5-flash"), "claude-sonnet-4-6");
    assert.equal(resolverClave("AIzaAntigua"), "sk-test-env");

    process.env.RAIZ_ANTHROPIC_BASE_URL = "";
    assert.equal(baseUrl(), "https://api.anthropic.com");

    process.env.RAIZ_MOCK_AI = "true";
    assert.equal(claveEntorno(), "");

    const getRes = await iaHandler(new Request("http://localhost/api/ia", { method: "GET" }));
    const getBody = await getRes.json();
    assert.equal(getRes.status, 200);
    assert.equal(getBody.activa, false);
    assert.equal(getBody.modoSimulado, true);
  } finally {
    process.env = prev;
  }
});

test("normalizarHistorial, extraerJson y POST /api/ia simulado", async () => {
  assert.deepEqual(
    normalizarHistorial([
      { role: "assistant", content: "hola" },
      { role: "user", content: "uno" },
      { role: "user", content: "dos" },
      { role: "model", content: "tres" },
    ]),
    [
      { role: "user", content: "uno\n\ndos" },
      { role: "assistant", content: "tres" },
    ],
  );
  assert.deepEqual(extraerJson('```json\n[{"producto":"Arroz 1kg","cantidad":2}]\n```'), [{ producto: "Arroz 1kg", cantidad: 2 }]);

  const origFetch = globalThis.fetch;
  const prevEnv = { ...process.env };
  try {
    process.env.RAIZ_MOCK_AI = "false";
    process.env.ANTHROPIC_API_KEY = "sk-pasarela";
    delete process.env.RAIZ_ANTHROPIC_BASE_URL;

    let capturado;
    globalThis.fetch = async (url, init) => {
      capturado = { url, headers: init.headers, body: JSON.parse(init.body) };
      return new Response(
        JSON.stringify({
          content: [
            { type: "web_search_tool_result", content: [{ title: "Plaza Vea", url: "https://plazavea.com.pe" }] },
            { type: "text", text: "Respuesta OK" },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const res = await iaHandler(
      new Request("http://localhost/api/ia", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accion: "buscar_precios_web",
          productos: [["Arroz 1kg", 1]],
          ciudad: "Lima",
          pais: "Perú",
          presupuestoTxt: "S/ 50",
        }),
      }),
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(capturado.url, "https://gpt.teamsoclo.site/v1/messages");
    assert.equal(capturado.headers["x-api-key"], "sk-pasarela");
    assert.equal(data.texto, "Respuesta OK");
    assert.deepEqual(data.fuentes, [["Plaza Vea", "https://plazavea.com.pe"]]);
  } finally {
    globalThis.fetch = origFetch;
    process.env = prevEnv;
  }
});
