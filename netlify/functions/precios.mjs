const CABECERAS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) PlanificadorGastos/2.0",
  Accept: "application/json",
};

const TIENDAS_PAIS = {
  PE: [
    ["Plaza Vea", "https://www.plazavea.com.pe"],
    ["Wong", "https://www.wong.pe"],
    ["Metro", "https://www.metro.pe"],
    ["Makro", "https://www.makro.plazavea.com.pe"],
    ["Shopstar", "https://www.shopstar.pe"],
    ["Flora y Fauna", "https://www.florayfauna.pe"],
    ["Oechsle", "https://www.oechsle.pe"],
    ["Promart", "https://www.promart.pe"],
    ["Farmacia Universal", "https://www.farmaciauniversal.com"],
  ],
  CO: [
    ["Olímpica", "https://www.olimpica.com"],
    ["Carulla", "https://www.carulla.com"],
  ],
  AR: [
    ["Carrefour", "https://www.carrefour.com.ar"],
    ["Disco", "https://www.disco.com.ar"],
    ["Vea", "https://www.vea.com.ar"],
    ["Jumbo", "https://www.jumbo.com.ar"],
  ],
  MX: [["Chedraui", "https://www.chedraui.com.mx"]],
};

const VACIAS = new Set([
  "de", "la", "el", "los", "las", "en", "con", "sin", "y", "para", "un", "una", "x", "bolsa", "paquete", "pack",
]);

const NO_ES = new Set([
  "sustrato", "cascarilla", "extractor", "bolsas", "bolsa", "recipiente", "olla", "comida", "juguete", "kit",
  "porta", "dispensador", "molde", "set", "cepillo", "funda", "alimento", "envase", "tapa", "vaso", "taza",
  "jarra", "colador", "rallador", "exprimidor", "contenedor", "organizador", "estuche", "lonchera",
]);

const FORMAS = new Set([
  "trozos", "trozo", "filete", "filetes", "lomo", "lomos", "lomitos", "hojuelas", "harina", "crema", "pure",
  "bebida", "conserva", "pechuga", "medallones", "sachet", "cubitos", "tallarin",
]);

export function normalizarTexto(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function palabrasClave(consulta) {
  return (normalizarTexto(consulta).match(/[a-zñ]+/g) || []).filter((w) => w.length > 1 && !VACIAS.has(w));
}

function variantes(k) {
  return new Set([k, `${k}s`, `${k}es`, k.replace(/s+$/, ""), k.endsWith("es") ? k.slice(0, -2) : k]);
}

export function esRelevante(nombre, claves) {
  const norm = normalizarTexto(nombre);
  return claves.every(
    (k) => norm.includes(k) || norm.includes(k.replace(/s+$/, "")) || (k.endsWith("es") && norm.includes(k.slice(0, -2))),
  );
}

export function esElProducto(nombre, claves) {
  if (!claves.length) return true;
  const tokens = normalizarTexto(nombre).match(/[a-zñ]+/g) || [];
  if (!tokens.length || NO_ES.has(tokens[0]) || tokens.includes("para")) return false;
  const vars = variantes(claves[0]);
  if (vars.has(tokens[0])) return esRelevante(nombre, claves);
  for (const i of [2, 3]) {
    if (tokens.length > i && vars.has(tokens[i]) && tokens[i - 1] === "de" && FORMAS.has(tokens[0])) {
      return esRelevante(nombre, claves);
    }
  }
  return false;
}

function extraer(productos, tienda, base, consulta, conAgotados = false) {
  const salida = [];
  for (const p of productos || []) {
    const items = p?.items || [];
    if (!items.length) continue;
    const sellers = items[0]?.sellers || [];
    if (!sellers.length) continue;
    const oferta = sellers[0]?.commertialOffer || {};
    const precio = Number(oferta.Price || oferta.spotPrice || 0);
    const stock = Number.parseInt(oferta.AvailableQuantity || 0, 10) || 0;
    if (!precio || (stock <= 0 && !conAgotados)) continue;
    let enlace = p.link || `/${p.linkText || ""}/p`;
    if (enlace.startsWith("/")) enlace = base + enlace;
    const imagen = items[0]?.images?.[0]?.imageUrl || null;
    salida.push({
      consulta,
      tienda,
      producto: String(p.productName || "").trim(),
      marca: p.brand || "",
      precio,
      precio_antes: Number(oferta.ListPrice || precio),
      url: enlace,
      imagen,
      stock,
    });
  }
  return salida;
}

async function buscarEnTienda(tienda, base, consulta, limite = 6, timeoutMs = 8000, conAgotados = false) {
  let datos = [];
  try {
    const u1 = `${base}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(consulta)}&O=OrderByScoreDESC&_from=0&_to=14`;
    const r1 = await fetch(u1, { headers: CABECERAS, signal: AbortSignal.timeout(timeoutMs) });
    if (r1.ok) {
      const d1 = await r1.json();
      if (Array.isArray(d1)) datos = d1;
    }
    if (!datos.length) {
      const u2 = `${base}/api/io/_v/api/intelligent-search/product_search/?query=${encodeURIComponent(consulta)}&count=15&page=1`;
      const r2 = await fetch(u2, { headers: CABECERAS, signal: AbortSignal.timeout(timeoutMs) });
      if (r2.ok) {
        const d2 = await r2.json();
        datos = Array.isArray(d2?.products) ? d2.products : [];
      }
    }
  } catch {
    return [];
  }

  const claves = palabrasClave(consulta);
  const encontrados = extraer(datos, tienda, base, consulta, conAgotados).filter((x) => esElProducto(x.producto, claves));
  if (claves.length) {
    const inicio = variantes(claves[0]);
    encontrados.sort((a, b) => {
      const tokA = (normalizarTexto(a.producto).match(/[a-zñ]+/g) || [""])[0];
      const tokB = (normalizarTexto(b.producto).match(/[a-zñ]+/g) || [""])[0];
      const prioA = inicio.has(tokA) ? 0 : 1;
      const prioB = inicio.has(tokB) ? 0 : 1;
      return prioA - prioB || a.precio - b.precio;
    });
  }
  return encontrados.slice(0, limite);
}

function jsonResp(cuerpo, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("accion") === "ubicacion") {
    try {
      const r = await fetch("https://ipapi.co/json/", { headers: CABECERAS, signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      return jsonResp({ pais: d.country_code || "", ciudad: d.city || "", region: d.region || "" });
    } catch (err) {
      return jsonResp({ error: err?.message || "No se pudo detectar la ubicación." }, 502);
    }
  }

  if (req.method !== "POST") return jsonResp({ error: "Método no permitido." }, 405);
  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResp({ error: "JSON inválido." }, 400);
  }

  const pais = String(body.pais || "PE");
  const consultas = Array.isArray(body.consultas) ? body.consultas.slice(0, 15) : [];
  const tiendasBase = Array.isArray(body.tiendas) ? body.tiendas : (TIENDAS_PAIS[pais] || []);
  const conAgotados = Boolean(body.conAgotados);

  const resultados = Object.fromEntries(consultas.map((c) => [c, []]));
  const tareas = [];
  for (const consulta of consultas) {
    for (const [tienda, base] of tiendasBase) {
      tareas.push(
        buscarEnTienda(tienda, base, consulta, 6, 8000, conAgotados).then((lote) => {
          resultados[consulta].push(...lote);
        }),
      );
    }
  }
  await Promise.all(tareas);
  for (const c of Object.keys(resultados)) {
    resultados[c].sort((a, b) => a.precio - b.precio);
  }
  return jsonResp({ resultados });
};

export const config = { path: "/api/precios" };
