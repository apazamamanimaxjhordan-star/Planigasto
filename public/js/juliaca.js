import { normalizarTexto } from "./analisis.js";

export const CENTRO = [-15.4932, -70.1356];

export const PUNTOS = [
  { nombre: "Mercado Manco Cápac", tipo: "Mercado", lat: -15.48644, lon: -70.13225, elegido: true },
  { nombre: "Mercado Túpac Amaru", tipo: "Mercado", lat: -15.48953, lon: -70.12624, elegido: true },
  { nombre: "Mercado Central Santa Bárbara", tipo: "Mercado", lat: -15.49139, lon: -70.13699, elegido: true },
  { nombre: "Mercado San José", tipo: "Mercado", lat: -15.48312, lon: -70.12873, elegido: true },
  { nombre: "Mercado Cerro Colorado", tipo: "Mercado", lat: -15.50199, lon: -70.12722, elegido: true },
  { nombre: "Plaza Vea · Real Plaza", tipo: "Supermercado", lat: -15.49443, lon: -70.13088, elegido: true },
  { nombre: "Mercado 24 de Octubre", tipo: "Mercado", lat: -15.48206, lon: -70.13168, elegido: false },
  { nombre: "Mercado Pedro Vilcapaza", tipo: "Mercado", lat: -15.48488, lon: -70.12523, elegido: false },
  { nombre: "Mercado Dominical Las Mercedes", tipo: "Feria", lat: -15.48433, lon: -70.13684, elegido: false },
  { nombre: "Mercado Internacional", tipo: "Mercado", lat: -15.44232, lon: -70.10508, elegido: false },
  { nombre: "Mercado San Luis", tipo: "Mercado", lat: -15.48771, lon: -70.15150, elegido: false },
  { nombre: "Mercado Ccancollani", tipo: "Mercado", lat: -15.48372, lon: -70.14965, elegido: false },
  { nombre: "Mercado San Camilo", tipo: "Mercado", lat: -15.47418, lon: -70.15180, elegido: false },
  { nombre: "Mercado 24 de Junio", tipo: "Mercado", lat: -15.51729, lon: -70.12799, elegido: false },
  { nombre: "Campo Ferial", tipo: "Feria", lat: -15.48988, lon: -70.14530, elegido: false },
  { nombre: "Mia Market", tipo: "Minimarket", lat: -15.49506, lon: -70.13274, elegido: false },
];

export const PLAZA_VEA = ["Plaza Vea", "https://www.plazavea.com.pe"];

const SINONIMOS = {
  pollo: "carne de pollo", res: "vacuno", carne: "vacuno", cerdo: "porcino", chancho: "porcino",
  papas: "papa", limones: "limon", tomates: "tomate", cebollas: "cebolla", zanahorias: "zanahoria",
  frejol: "frijol", frejoles: "frijol", lentejas: "lenteja", naranjas: "naranja", platano: "platano",
};

export function distanciaKm(a, b) {
  const rad = Math.PI / 180;
  const la1 = a[0] * rad;
  const lo1 = a[1] * rad;
  const la2 = b[0] * rad;
  const lo2 = b[1] * rad;
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

export function rutaCorta(inicio, puntos) {
  const pendientes = [...puntos];
  let actual = inicio;
  const orden = [];
  let total = 0;
  while (pendientes.length) {
    let idx = 0;
    let minD = distanciaKm(actual, [pendientes[0].lat, pendientes[0].lon]);
    for (let i = 1; i < pendientes.length; i++) {
      const d = distanciaKm(actual, [pendientes[i].lat, pendientes[i].lon]);
      if (d < minD) {
        minD = d;
        idx = i;
      }
    }
    const sig = pendientes.splice(idx, 1)[0];
    total += minD;
    orden.push(sig);
    actual = [sig.lat, sig.lon];
  }
  return [orden, total];
}

export function buscarSisap(consulta, filas) {
  const texto = normalizarTexto(consulta);
  const palabras = (texto.match(/[a-zñ]+/g) || [])
    .map((p) => SINONIMOS[p] || p)
    .filter((p) => p.length > 2);
  if (!palabras.length) return [];
  const primera = palabras[0];
  const candidatos = [];
  for (const f of filas || []) {
    const nombre = normalizarTexto(f.producto);
    if (nombre.includes(primera) || (primera.length > 4 && nombre.includes(primera.replace(/s+$/, "")))) {
      let extra = 0;
      for (const p of palabras.slice(1)) {
        if (nombre.includes(p)) extra++;
      }
      candidatos.push([-extra, f.minorista || f.mayorista || 1e9, f]);
    }
  }
  candidatos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return candidatos.map((c) => c[2]);
}

export function cadenaDe(nombreLugar, tiendas) {
  const n = normalizarTexto(nombreLugar);
  const ordenadas = [...(tiendas || [])].sort((a, b) => b[0].length - a[0].length);
  for (const [nombre, base] of ordenadas) {
    if (n.includes(normalizarTexto(nombre))) return [nombre, base];
  }
  return null;
}
