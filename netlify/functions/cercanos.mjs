const CABECERAS = { "User-Agent": "PlanificadorGastos/2.0 (app de finanzas personales)" };
const PLACES = "https://places.googleapis.com/v1/places";
const CAMPOS =
  "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType," +
  "places.types,places.currentOpeningHours.openNow,places.rating,places.googleMapsUri";

const TIPOS = {
  supermarket: "Supermercado",
  grocery_store: "Bodega",
  convenience_store: "Minimarket",
  marketplace: "Mercado",
  market: "Mercado",
  greengrocer: "Verdulería",
  convenience: "Minimarket",
  wholesale_store: "Mayorista",
  food_store: "Tienda de alimentos",
};
const MERCADO = ["mercado", "feria", "ferial", "abasto", "mercadillo"];

function leerEnv(nombre) {
  const deNetlify = typeof globalThis.Netlify !== "undefined" && globalThis.Netlify?.env
    ? globalThis.Netlify.env.get(nombre)
    : undefined;
  return (deNetlify ?? process.env?.[nombre] ?? "").trim();
}

function normalizarTexto(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function distanciaKm(a, b) {
  const rad = Math.PI / 180;
  const la1 = a[0] * rad;
  const lo1 = a[1] * rad;
  const la2 = b[0] * rad;
  const lo2 = b[1] * rad;
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function crearLugar(nombre, tipo, lat, lon, origen, extra = {}) {
  return {
    nombre,
    tipo,
    lat,
    lon,
    origen,
    abierto: extra.abierto ?? null,
    direccion: extra.direccion || "",
    valoracion: extra.valoracion ?? null,
    mapa: extra.mapa || "",
  };
}

async function lugarDe(lat, lon, clave) {
  if (clave) {
    const u = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&key=${encodeURIComponent(clave)}&language=es`;
    const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
    const datos = r.ok ? await r.json() : {};
    if (datos.status === "OK") {
      const comp = {};
      for (const res of (datos.results || []).slice(0, 3)) {
        for (const c of res.address_components || []) {
          for (const t of c.types || []) comp[t] = c;
        }
      }
      return {
        ciudad: (comp.locality || comp.administrative_area_level_2 || {}).long_name || "",
        region: (comp.administrative_area_level_1 || {}).long_name || "",
        pais: (comp.country || {}).short_name || "",
        direccion: datos.results?.[0]?.formatted_address || "",
      };
    }
  }
  const u = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=16&accept-language=es`;
  const r = await fetch(u, { headers: CABECERAS, signal: AbortSignal.timeout(10000) });
  const d = r.ok ? await r.json() : {};
  const a = d.address || {};
  return {
    ciudad: a.city || a.town || a.village || a.county || "",
    region: a.state || "",
    pais: String(a.country_code || "").toUpperCase(),
    direccion: d.display_name || "",
  };
}

async function buscarDireccion(texto, clave) {
  if (clave) {
    const u = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(texto)}&key=${encodeURIComponent(clave)}&language=es`;
    const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
    const datos = r.ok ? await r.json() : {};
    if (datos.status === "OK") {
      const loc = datos.results[0].geometry.location;
      return { lat: loc.lat, lon: loc.lng };
    }
  }
  const u = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(texto)}&format=jsonv2&limit=1`;
  const r = await fetch(u, { headers: CABECERAS, signal: AbortSignal.timeout(10000) });
  const res = r.ok ? await r.json() : [];
  return res.length ? { lat: Number(res[0].lat), lon: Number(res[0].lon) } : null;
}

async function buscarGoogle(lat, lon, radioM, clave) {
  const cab = { "Content-Type": "application/json", "X-Goog-Api-Key": clave, "X-Goog-FieldMask": CAMPOS };
  const circulo = { circle: { center: { latitude: lat, longitude: lon }, radius: Number(radioM) } };
  const lugares = [];
  const r1 = await fetch(`${PLACES}:searchNearby`, {
    method: "POST",
    headers: cab,
    body: JSON.stringify({
      includedTypes: ["supermarket", "grocery_store", "convenience_store"],
      maxResultCount: 20,
      rankPreference: "DISTANCE",
      locationRestriction: circulo,
      languageCode: "es",
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!r1.ok) {
    const err = await r1.json().catch(() => ({}));
    throw new Error(`Google respondió ${r1.status}: ${err?.error?.message || r1.statusText}`);
  }
  lugares.push(...((await r1.json()).places || []));
  const r2 = await fetch(`${PLACES}:searchText`, {
    method: "POST",
    headers: cab,
    body: JSON.stringify({ textQuery: "mercado de abastos", maxResultCount: 20, locationBias: circulo, languageCode: "es" }),
    signal: AbortSignal.timeout(12000),
  });
  if (r2.ok) lugares.push(...((await r2.json()).places || []));

  const salida = [];
  const vistos = new Set();
  for (const p of lugares) {
    if (!p?.location || vistos.has(p.id)) continue;
    vistos.add(p.id);
    let tipo = TIPOS[p.primaryType] || "";
    if (!tipo) {
      tipo = normalizarTexto(p.displayName?.text || "").includes("mercado") ? "Mercado" : "Tienda";
    }
    salida.push(
      crearLugar(p.displayName?.text || "Sin nombre", tipo, p.location.latitude, p.location.longitude, "Google Maps", {
        abierto: p.currentOpeningHours?.openNow ?? null,
        direccion: p.formattedAddress || "",
        valoracion: p.rating ?? null,
        mapa: p.googleMapsUri || "",
      }),
    );
  }
  return salida;
}

const esperar = (ms) => new Promise((res) => setTimeout(res, ms));

async function buscarOsm(lat, lon, radioM) {
  const dLat = radioM / 111000;
  const dLon = dLat / Math.max(0.2, Math.abs(Math.cos((lat * Math.PI) / 180)));
  const caja = `${lon - dLon},${lat + dLat},${lon + dLon},${lat - dLat}`;
  const queries = ["[supermarket]", "[marketplace]", "[convenience]", "[greengrocer]"];
  const salida = [];
  for (let i = 0; i < queries.length; i++) {
    if (i > 0) await esperar(1050);
    try {
      const u = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(queries[i])}&format=jsonv2&limit=25&bounded=1&viewbox=${encodeURIComponent(caja)}&accept-language=es`;
      const r = await fetch(u, { headers: CABECERAS, signal: AbortSignal.timeout(12000) });
      const res = r.ok ? await r.json() : [];
      for (const x of res) {
        const nombre = x.name || "";
        if (!nombre || nombre.toLowerCase() === "tienda") continue;
        if (x.type === "marketplace" && !MERCADO.some((w) => normalizarTexto(nombre).includes(w))) continue;
        salida.push(
          crearLugar(nombre, TIPOS[x.type] || "Tienda", Number(x.lat), Number(x.lon), "OpenStreetMap", {
            direccion: x.display_name || "",
          }),
        );
      }
    } catch { /* continúa con el siguiente tipo */ }
  }
  return salida;
}

function jsonResp(cuerpo, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default async (req) => {
  const url = new URL(req.url);
  const accion = url.searchParams.get("accion");
  const clave = leerEnv("GOOGLE_MAPS_API_KEY");

  try {
    if (accion === "estado") {
      return jsonResp({ conGoogle: Boolean(clave) });
    }
    if (accion === "lugar") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      return jsonResp(await lugarDe(lat, lon, clave));
    }
    if (accion === "buscar") {
      const q = url.searchParams.get("q") || "";
      return jsonResp({ posicion: q ? await buscarDireccion(q, clave) : null });
    }
    if (accion === "tiendas") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const radio = Number(url.searchParams.get("radio") || 2000);
      let fuente = clave ? "Google Maps" : "OpenStreetMap";
      let crudos;
      let aviso = "";
      try {
        crudos = clave ? await buscarGoogle(lat, lon, radio, clave) : await buscarOsm(lat, lon, radio);
      } catch (err) {
        if (clave) {
          aviso = String(err?.message || err);
          fuente = "OpenStreetMap";
          crudos = await buscarOsm(lat, lon, radio);
        } else {
          throw err;
        }
      }
      const unicos = new Map();
      for (const p of crudos) {
        p.km = distanciaKm([lat, lon], [p.lat, p.lon]);
        const key = `${normalizarTexto(p.nombre)}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;
        if (p.km * 1000 <= radio * 1.15 && !unicos.has(key)) unicos.set(key, p);
      }
      const lugares = [...unicos.values()].sort((a, b) => a.km - b.km);
      return jsonResp({ lugares, fuente, aviso });
    }
    return jsonResp({ error: "Acción no reconocida." }, 400);
  } catch (err) {
    return jsonResp({ error: err?.message || "Error consultando lugares cercanos." }, 502);
  }
};

export const config = { path: "/api/cercanos" };
