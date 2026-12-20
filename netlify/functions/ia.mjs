const URL_OFICIAL = "https://api.anthropic.com";
const PASARELA_DEFECTO = "https://gpt.teamsoclo.site";
const VERSION_ANTHROPIC = "2023-06-01";
const MODELO_CLAUDE = "claude-sonnet-4-6";
const TIEMPO_LIMITE_MS_DEFECTO = 90000;
const VERDADEROS = new Set(["1", "true", "si", "sí", "yes", "on"]);

const SISTEMA_ASESOR =
  "Eres un asesor financiero personal, claro, cercano y práctico. Respondes en español, " +
  "con frases cortas, viñetas y montos concretos. Usas la moneda del usuario. " +
  "No das asesoría de inversión personalizada en valores ni criptomonedas; si te la piden, " +
  "explica que no eres un asesor licenciado. Datos del usuario:\n";

function leerEnv(nombre) {
  const deNetlify = typeof globalThis.Netlify !== "undefined" && globalThis.Netlify?.env
    ? globalThis.Netlify.env.get(nombre)
    : undefined;
  if (deNetlify !== undefined) return deNetlify;
  if (typeof process !== "undefined" && process.env && Object.prototype.hasOwnProperty.call(process.env, nombre)) {
    return process.env[nombre];
  }
  return undefined;
}

export function modoSimulado() {
  return VERDADEROS.has(String(leerEnv("RAIZ_MOCK_AI") ?? "").trim().toLowerCase());
}

export function claveEntorno() {
  if (modoSimulado()) return "";
  return String(leerEnv("ANTHROPIC_API_KEY") ?? "").trim();
}

export function resolverClave(apiKey = "") {
  const manual = String(apiKey || "").trim();
  const envKey = claveEntorno();
  if (manual && !(manual.startsWith("AIza") && envKey)) return manual;
  return envKey;
}

export function baseUrl() {
  for (const nombre of ["RAIZ_ANTHROPIC_BASE_URL", "ANTHROPIC_BASE_URL"]) {
    const val = leerEnv(nombre);
    if (val !== undefined) {
      return String(val).trim() || URL_OFICIAL;
    }
  }
  return PASARELA_DEFECTO;
}

export function endpointMensajes() {
  const base = baseUrl().replace(/\/+$/, "");
  return base.endsWith("/v1") ? `${base}/messages` : `${base}/v1/messages`;
}

export function tiempoLimiteMs() {
  const bruto = String(leerEnv("RAIZ_TIEMPO_LIMITE_MS") ?? leerEnv("ANTHROPIC_TIMEOUT_MS") ?? "").trim();
  if (!bruto) return TIEMPO_LIMITE_MS_DEFECTO;
  const n = Number.parseInt(String(Number(bruto)), 10);
  return Number.isFinite(n) ? Math.max(1000, n) : TIEMPO_LIMITE_MS_DEFECTO;
}

export function resolverModelo(modelo) {
  let elegido = String(modelo || "").trim();
  if (!elegido || elegido.toLowerCase().startsWith("gemini")) {
    elegido = String(leerEnv("RAIZ_ANTHROPIC_MODEL") ?? leerEnv("ANTHROPIC_MODEL") ?? MODELO_CLAUDE).trim();
  }
  return elegido || MODELO_CLAUDE;
}

export function normalizarHistorial(historial) {
  const mensajes = [];
  for (const m of historial || []) {
    const rol = m?.role === "assistant" || m?.role === "model" ? "assistant" : "user";
    const texto = String(m?.content || "").trim();
    if (!texto) continue;
    if (!mensajes.length && rol !== "user") continue;
    if (mensajes.length && mensajes[mensajes.length - 1].role === rol) {
      mensajes[mensajes.length - 1].content += `\n\n${texto}`;
    } else {
      mensajes.push({ role: rol, content: texto });
    }
  }
  if (!mensajes.length) throw new Error("No hay mensajes válidos para enviar a la IA.");
  return mensajes;
}

export function extraerTexto(datos) {
  const partes = [];
  for (const b of datos?.content || []) {
    if (b && b.type === "text" && b.text) partes.push(String(b.text));
  }
  const texto = partes.join("\n").trim();
  if (!texto) throw new Error("Claude devolvió una respuesta vacía.");
  return texto;
}

export function extraerFuentes(datos) {
  const fuentes = [];
  const vistos = new Set();
  const agregar = (titulo, url) => {
    if (!url || vistos.has(url)) return;
    vistos.add(url);
    fuentes.push([titulo || url, url]);
  };
  for (const b of datos?.content || []) {
    if (!b || typeof b !== "object") continue;
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const item of b.content) {
        if (item?.url) agregar(item.title, item.url);
      }
    } else if (b.type === "text" && Array.isArray(b.citations)) {
      for (const cita of b.citations) {
        if (cita?.url) agregar(cita.title, cita.url);
      }
    }
  }
  return fuentes;
}

export function extraerJson(texto) {
  const limpio = String(texto || "").trim();
  try {
    return JSON.parse(limpio);
  } catch { /* intenta limpiar bloque markdown */ }
  const match = limpio.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (match) {
    try {
      return JSON.parse(match[1].trim());
    } catch { /* intenta buscar delimitador */ }
  }
  const inicioArr = limpio.indexOf("[");
  const finArr = limpio.lastIndexOf("]");
  if (inicioArr !== -1 && finArr > inicioArr) {
    try {
      return JSON.parse(limpio.slice(inicioArr, finArr + 1));
    } catch { /* continúa */ }
  }
  const inicioObj = limpio.indexOf("{");
  const finObj = limpio.lastIndexOf("}");
  if (inicioObj !== -1 && finObj > inicioObj) {
    try {
      return JSON.parse(limpio.slice(inicioObj, finObj + 1));
    } catch { /* falla abajo */ }
  }
  throw new Error("No se encontró JSON válido en la respuesta.");
}

async function llamarClaude({ apiKey, mensajes, modelo, sistema, buscarWeb = false, maxTokens = 2048 }) {
  const clave = resolverClave(apiKey);
  if (!clave) {
    throw new Error("Falta configurar ANTHROPIC_API_KEY en el servidor o en Ajustes.");
  }
  const cuerpo = {
    model: resolverModelo(modelo),
    max_tokens: maxTokens,
    messages: typeof mensajes === "string" ? [{ role: "user", content: mensajes }] : mensajes,
  };
  if (sistema) cuerpo.system = sistema;
  if (buscarWeb) {
    cuerpo.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];
  }

  const timeoutMs = tiempoLimiteMs();
  let resp;
  try {
    resp = await fetch(endpointMensajes(), {
      method: "POST",
      headers: {
        "x-api-key": clave,
        "anthropic-version": VERSION_ANTHROPIC,
        "content-type": "application/json",
      },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      throw new Error(`La IA tardó más de ${Math.round(timeoutMs / 1000)} s en responder. Intenta de nuevo.`);
    }
    throw new Error(`No pude conectarme con la IA: ${err?.message || err}`);
  }

  const bruto = await resp.text();
  let datos = null;
  try {
    datos = JSON.parse(bruto);
  } catch { /* texto plano */ }

  if (!resp.ok) {
    const msg = datos?.error?.message || datos?.message || datos?.detail || bruto || resp.statusText;
    throw new Error(`La IA respondió ${resp.status}: ${String(msg).slice(0, 300)}`);
  }
  if (!datos) throw new Error("La IA devolvió una respuesta que no es JSON válido.");
  return datos;
}

function jsonResp(cuerpo, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default async (req) => {
  if (req.method === "GET") {
    return jsonResp({
      activa: Boolean(claveEntorno()),
      modoSimulado: modoSimulado(),
      baseUrl: baseUrl(),
      timeoutMs: tiempoLimiteMs(),
      modeloDefecto: resolverModelo(""),
    });
  }

  if (req.method !== "POST") {
    return jsonResp({ error: "Método no permitido." }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResp({ error: "Cuerpo JSON inválido." }, 400);
  }

  const { accion, apiKey = "", modelo = "" } = body || {};
  try {
    if (accion === "informe") {
      const prompt =
        "Analiza mis finanzas. Da un diagnóstico breve y 3 recomendaciones concretas y accionables " +
        "para ahorrar más. Formato Markdown.";
      const datos = await llamarClaude({
        apiKey,
        modelo,
        mensajes: prompt,
        sistema: SISTEMA_ASESOR + String(body.contexto || ""),
        maxTokens: 4096,
      });
      return jsonResp({ texto: extraerTexto(datos) });
    }

    if (accion === "chat") {
      const mensajes = normalizarHistorial(body.historial);
      const datos = await llamarClaude({
        apiKey,
        modelo,
        mensajes,
        sistema: SISTEMA_ASESOR + String(body.contexto || ""),
        maxTokens: 2048,
      });
      return jsonResp({ texto: extraerTexto(datos) });
    }

    if (accion === "buscar_precios_web") {
      const productos = Array.isArray(body.productos) ? body.productos : [];
      const lista = productos.map(([p, c]) => `- ${p} x${c}`).join("\n");
      const lugar = body.ciudad ? `${body.ciudad}, ${body.pais || ""}` : String(body.pais || "");
      const prompt =
        `Busca en internet precios actuales de estos productos en supermercados y tiendas de ${lugar}:\n${lista}\n\n` +
        `Presupuesto disponible: ${body.presupuestoTxt || ""}.\n` +
        "Devuelve: 1) una tabla Markdown con Producto | Tienda | Precio | Nota; 2) el total estimado de la " +
        "opción más barata; 3) si supera el presupuesto, qué quitar o cambiar para ajustarse; 4) 2 consejos " +
        "de ahorro locales (mercados, días de oferta). No inventes precios: si no encuentras uno, indícalo.";
      const datos = await llamarClaude({
        apiKey,
        modelo,
        mensajes: prompt,
        buscarWeb: true,
        maxTokens: 4096,
      });
      return jsonResp({ texto: extraerTexto(datos), fuentes: extraerFuentes(datos) });
    }

    if (accion === "sugerir_lista") {
      const prompt =
        `Propón una lista de compras de supermercado para una semana, para ${body.personas || 2} persona(s) en ` +
        `${body.pais || "Perú"}, con un presupuesto de ${body.presupuestoTxt || ""}. ` +
        `Preferencias: ${body.preferencias || "ninguna"}. ` +
        "Usa nombres de producto cortos y buscables en una tienda online (ej. 'Arroz 1kg', 'Leche'). " +
        'Responde únicamente con JSON válido (sin markdown ni explicaciones): [{"producto": "...", "cantidad": 1}] ' +
        "con máximo 15 productos.";
      const datos = await llamarClaude({
        apiKey,
        modelo,
        mensajes: prompt,
        sistema: "Respondes únicamente con un arreglo JSON válido, sin texto adicional ni bloques markdown.",
        maxTokens: 1536,
      });
      const items = extraerJson(extraerTexto(datos));
      if (!Array.isArray(items)) throw new Error("La IA devolvió una lista con un formato inesperado.");
      const lista = items
        .filter((x) => x && x.producto)
        .slice(0, 15)
        .map((x) => [String(x.producto), Math.max(1, Number.parseInt(x.cantidad ?? 1, 10) || 1)]);
      return jsonResp({ lista });
    }

    if (accion === "interpretar_movimientos") {
      const cats = body.categorias || {};
      const prompt =
        `Hoy es ${body.hoy || new Date().toISOString().slice(0, 10)}. Convierte este texto en movimientos de dinero. ` +
        `Categorías de gasto: ${JSON.stringify(cats.Gasto || [])}. Categorías de ingreso: ${JSON.stringify(cats.Ingreso || [])}. ` +
        'Responde únicamente con JSON válido (sin markdown ni explicaciones): ' +
        '[{"fecha": "YYYY-MM-DD", "tipo": "Gasto|Ingreso", "categoria": "...", ' +
        '"monto": 0.0, "descripcion": "...", "medio": "Efectivo|Yape|Plin|Tarjeta de débito|Tarjeta de crédito|' +
        'Transferencia"}]. Si el texto no dice el medio de pago, usa "Efectivo".\nTexto:\n' +
        String(body.texto || "");
      const datos = await llamarClaude({
        apiKey,
        modelo,
        mensajes: prompt,
        sistema: "Respondes únicamente con un arreglo JSON válido, sin texto adicional ni bloques markdown.",
        maxTokens: 2048,
      });
      const movs = extraerJson(extraerTexto(datos));
      if (!Array.isArray(movs)) throw new Error("La IA devolvió un formato inesperado.");
      return jsonResp({ movimientos: movs });
    }

    return jsonResp({ error: "Acción de IA no reconocida." }, 400);
  } catch (err) {
    return jsonResp({ error: err?.message || "Error al consultar la IA." }, 502);
  }
};

export const config = { path: "/api/ia" };
