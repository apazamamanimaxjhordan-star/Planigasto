import {
  CATEGORIAS, DESEOS, MEDIO_DEFECTO, MEDIOS, MESES, NECESIDADES,
  PALABRAS_CATEGORIA, PALABRAS_INGRESO, PALABRAS_MEDIO,
} from "./config.js";

export const FIJAS = new Set(["Vivienda", "Servicios", "Educación"]);

const UNIDADES = new Set([
  "kg", "k", "g", "gr", "grs", "l", "lt", "lts", "ml", "x", "un", "und", "unid", "unidades",
  "%", "cc", "oz", "mg", "kilos", "kilo", "litros", "litro", "pack", "personas", "dias", "días",
]);
const MONEDA_PAL = new Set(["soles", "sol", "pesos", "dolares", "dólares", "bs", "euros", "lucas", "mangos", "bolivianos"]);

export function hoyISO(hoy = new Date()) {
  const y = hoy.getFullYear();
  const m = String(hoy.getMonth() + 1).padStart(2, "0");
  const d = String(hoy.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fechaDesdeISO(iso) {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

export function desplazarFecha(iso, dias) {
  const f = fechaDesdeISO(iso) || new Date();
  f.setDate(f.getDate() + dias);
  return hoyISO(f);
}

export function desplazarMes(anio, mes, k) {
  const idx = anio * 12 + (mes - 1) + k;
  const nuevoAnio = Math.floor(idx / 12);
  const nuevoMes = ((idx % 12) + 12) % 12 + 1;
  return [nuevoAnio, nuevoMes];
}

export function mesAnterior(periodo) {
  const [a, m] = periodo.split("-").map(Number);
  const [na, nm] = desplazarMes(a, m, -1);
  return `${na}-${String(nm).padStart(2, "0")}`;
}

export function enumerar(items) {
  const lista = (items || []).map(String);
  if (lista.length <= 1) return lista.join("");
  return `${lista.slice(0, -1).join(", ")} y ${lista[lista.length - 1]}`;
}

export function etiquetaMes(periodo) {
  const [anio, mes] = String(periodo || "").split("-");
  const idx = Number(mes) - 1;
  return MESES[idx] ? `${MESES[idx]} ${anio}` : periodo;
}

export function diasDelMes(periodo) {
  const [anio, mes] = periodo.split("-").map(Number);
  return new Date(anio, mes, 0).getDate();
}

export function fmt(valor, moneda = "S/", decimales = 2) {
  const num = Number(valor || 0);
  return `${moneda} ${num.toLocaleString("en-US", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })}`;
}

export function escHtml(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function totales(movs) {
  let ingresos = 0;
  let gastos = 0;
  for (const m of movs || []) {
    if (m.tipo === "Ingreso") ingresos += Number(m.monto || 0);
    else if (m.tipo === "Gasto") gastos += Number(m.monto || 0);
  }
  return [ingresos, gastos, ingresos - gastos];
}

export function gastoPorCategoria(movs) {
  const mapa = {};
  for (const m of movs || []) {
    if (m.tipo === "Gasto") {
      mapa[m.categoria] = (mapa[m.categoria] || 0) + Number(m.monto || 0);
    }
  }
  return Object.entries(mapa).sort((a, b) => b[1] - a[1]);
}

export function gastoPorMedio(movs) {
  const mapa = {};
  for (const m of movs || []) {
    if (m.tipo === "Gasto") {
      const med = m.medio || MEDIO_DEFECTO;
      mapa[med] = (mapa[med] || 0) + Number(m.monto || 0);
    }
  }
  return Object.entries(mapa).sort((a, b) => b[1] - a[1]);
}

export function desglose503020(movs) {
  const [ingresos, , saldo] = totales(movs);
  if (ingresos === 0) return null;
  const porCat = gastoPorCategoria(movs);
  let nec = 0;
  let des = 0;
  for (const [c, v] of porCat) {
    if (NECESIDADES.has(c)) nec += v;
    else if (DESEOS.has(c)) des += v;
  }
  return {
    necesidades: (nec / ingresos) * 100,
    deseos: (des / ingresos) * 100,
    ahorro: (saldo / ingresos) * 100,
  };
}

export function promediosMensuales(movs, antesDe, meses = 3) {
  const mesesUnicos = [...new Set((movs || []).map((m) => String(m.fecha || "").slice(0, 7)).filter((m) => m && m < antesDe))].sort();
  const previos = mesesUnicos.slice(-meses);
  if (!previos.length) return null;
  const setPrev = new Set(previos);
  const sub = movs.filter((m) => setPrev.has(String(m.fecha || "").slice(0, 7)));
  const n = previos.length;
  const [ingresos, gastos, saldo] = totales(sub);
  const porCat = Object.fromEntries(gastoPorCategoria(sub).map(([c, v]) => [c, v / n]));
  return { meses: n, ingresos: ingresos / n, gastos: gastos / n, saldo: saldo / n, porCategoria: porCat };
}

export function proyeccionMes(movs, periodo, hoy = hoyISO()) {
  if (periodo !== hoy.slice(0, 7)) return null;
  const dias = diasDelMes(periodo);
  const diaHoy = Number(hoy.slice(8, 10));
  const [ingresos, gastos, saldo] = totales(movs);
  let variables = 0;
  for (const m of movs || []) {
    if (m.tipo !== "Gasto") continue;
    const esFijo = FIJAS.has(m.categoria) || String(m.descripcion || "").includes("(fijo)");
    if (!esFijo) variables += Number(m.monto || 0);
  }
  const diario = variables / Math.max(diaHoy, 1);
  const restantes = dias - diaHoy + 1;
  return {
    dia: diaHoy,
    dias,
    restantes,
    gastado: gastos,
    diario,
    proyectado: gastos + diario * (dias - diaHoy),
    disponibleDia: Math.max(saldo, 0) / restantes,
  };
}

export function estadoPresupuestos(movs, presupuestos) {
  const porCat = Object.fromEntries(gastoPorCategoria(movs));
  return Object.entries(presupuestos || {})
    .filter(([, limite]) => Number(limite) > 0)
    .map(([categoria, limite]) => {
      const lim = Number(limite);
      const gastado = Number(porCat[categoria] || 0);
      return { categoria, limite: lim, gastado, restante: lim - gastado, pct: lim ? gastado / lim : 0 };
    })
    .sort((a, b) => b.pct - a.pct);
}

export function avanceMetas(metas, ahorroMensual, hoy = hoyISO()) {
  const h = fechaDesdeISO(hoy) || new Date();
  return (metas || []).map((m) => {
    const objetivo = Number(m.objetivo || 0);
    const ahorrado = Number(m.ahorrado || 0);
    const falta = Math.max(objetivo - ahorrado, 0);
    let necesarioMes = null;
    let mesesRestantes = null;
    if (m.fecha_limite) {
      const lim = fechaDesdeISO(m.fecha_limite);
      if (lim) {
        mesesRestantes = Math.max((lim.getFullYear() - h.getFullYear()) * 12 + (lim.getMonth() - h.getMonth()), 1);
        necesarioMes = falta / mesesRestantes;
      }
    }
    const mesesEstimados = ahorroMensual > 0 ? falta / ahorroMensual : null;
    return {
      ...m,
      objetivo,
      ahorrado,
      falta,
      pct: objetivo ? ahorrado / objetivo : 0,
      necesarioMes,
      mesesRestantes,
      mesesEstimados,
      aTiempo: necesarioMes === null ? null : ahorroMensual >= necesarioMes,
    };
  });
}

export function normalizarTexto(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function coincide(textoNorm, palabras) {
  const rawTokens = textoNorm.match(/[a-zñ]+/g) || [];
  const tokens = new Set(rawTokens);
  for (const tok of rawTokens) tokens.add(tok.replace(/s+$/, ""));
  return palabras.some((p) => (p.includes(" ") && textoNorm.includes(p)) || tokens.has(p));
}

export function adivinarCategoria(texto, tipo = "Gasto") {
  const norm = normalizarTexto(texto);
  const fuente = tipo === "Ingreso" ? PALABRAS_INGRESO : PALABRAS_CATEGORIA;
  for (const [cat, palabras] of Object.entries(fuente)) {
    if (coincide(norm, palabras)) return cat;
  }
  return "Otros";
}

export function adivinarMedio(texto) {
  const norm = normalizarTexto(texto);
  for (const [medio, palabras] of Object.entries(PALABRAS_MEDIO)) {
    if (coincide(norm, palabras)) return medio;
  }
  return null;
}

function sinTildeRegex(palabra) {
  const mapa = { a: "[aá]", e: "[eé]", i: "[ií]", o: "[oó]", u: "[uú]" };
  return [...palabra].map((c) => mapa[c] || c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
}

const TODAS_PALABRAS_MEDIO = [...new Set(Object.values(PALABRAS_MEDIO).flat())].sort((a, b) => b.length - a.length);
const RE_MEDIO = new RegExp(
  `\\b(?:(?:pagu[eé] |pagado )?(?:con|por|en) (?:la |el |mi )?)?(?:${TODAS_PALABRAS_MEDIO.map(sinTildeRegex).join("|")})\\b`,
  "gi",
);
const RE_FECHA = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/;
const RE_NUM = /(s\/\.?|\$|bs\.?|€)?\s*(\d+(?:[.,]\d{1,2})?)(\s*[a-zñ%]+)?/gi;

export function interpretarLinea(linea, hoy = hoyISO()) {
  const original = String(linea || "").trim();
  if (!original) return null;
  let t = original.toLowerCase();

  let fecha = hoy;
  if (/\banteayer\b/.test(t)) fecha = desplazarFecha(hoy, -2);
  else if (/\bayer\b/.test(t)) fecha = desplazarFecha(hoy, -1);

  const mf = t.match(RE_FECHA);
  if (mf) {
    const [, d, mo, y] = mf;
    const anio = y ? (Number(y) < 100 ? Number(y) + 2000 : Number(y)) : Number(hoy.slice(0, 4));
    const dia = Number(d);
    const mes = Number(mo);
    const dt = new Date(anio, mes - 1, dia);
    if (dt.getFullYear() === anio && dt.getMonth() === mes - 1 && dt.getDate() === dia) {
      fecha = hoyISO(dt);
      t = `${t.slice(0, mf.index)} ${t.slice(mf.index + mf[0].length)}`;
    }
  }

  const candidatos = [];
  for (const mm of t.matchAll(RE_NUM)) {
    const simbolo = mm[1];
    const numero = mm[2];
    const sufijo = mm[3] || "";
    const suf = sufijo.trim();
    if (UNIDADES.has(suf)) continue;
    const peso = simbolo || MONEDA_PAL.has(suf) ? 2 : 1;
    const numInicio = mm.index + mm[0].indexOf(numero);
    const finNum = numInicio + numero.length + (MONEDA_PAL.has(suf) ? sufijo.length : 0);
    candidatos.push({ peso, start: mm.index, monto: Number(numero.replace(",", ".")), ini: mm.index, fin: finNum });
  }
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => a.peso - b.peso || a.start - b.start);
  const mejor = candidatos[candidatos.length - 1];
  if (!(mejor.monto > 0)) return null;

  const norm = normalizarTexto(t);
  const tipo = Object.values(PALABRAS_INGRESO).some((p) => coincide(norm, p)) ? "Ingreso" : "Gasto";
  const medio = adivinarMedio(t) || MEDIO_DEFECTO;
  let resto = `${t.slice(0, mejor.ini)} ${t.slice(mejor.fin)}`;
  resto = resto
    .replace(/\b(hoy|ayer|anteayer|soles?|pesos|d[oó]lares|euros|bolivianos|bs)\b|s\/\.?|\$|€/gi, " ")
    .replace(RE_MEDIO, " ")
    .replace(/\s+/g, " ")
    .replace(/^[ -,.:;]+|[ -,.:;]+$/g, "");
  const categoria = adivinarCategoria(resto || t, tipo);
  const descripcion = resto ? resto[0].toUpperCase() + resto.slice(1) : categoria;
  return {
    fecha,
    tipo,
    categoria,
    monto: Math.round(mejor.monto * 100) / 100,
    descripcion,
    medio,
  };
}

export function normalizarFila(r) {
  const fechaStr = String(r?.fecha || "").trim().slice(0, 10);
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fechaStr) ? fechaStr : null;
  const montoNum = r?.monto === null || r?.monto === undefined || r?.monto === "" ? null : Math.round(Number(r.monto) * 100) / 100;
  const medRaw = String(r?.medio || "").trim();
  const medio = MEDIOS.includes(medRaw) ? medRaw : adivinarMedio(medRaw) || MEDIO_DEFECTO;
  return {
    id: r?.id ?? undefined,
    fecha: fechaValida,
    tipo: r?.tipo ? String(r.tipo).trim() : null,
    categoria: r?.categoria ? String(r.categoria).trim() : null,
    monto: Number.isFinite(montoNum) ? montoNum : null,
    descripcion: String(r?.descripcion || "").trim(),
    medio,
  };
}

export function validarFila(f) {
  if (!f.fecha) return "falta la fecha.";
  if (!CATEGORIAS[f.tipo]) return "el tipo debe ser Gasto o Ingreso.";
  if (!CATEGORIAS[f.tipo].includes(f.categoria)) {
    return `la categoría «${f.categoria || "—"}» no es válida para un ${f.tipo.toLowerCase()}.`;
  }
  if (f.monto === null || f.monto <= 0) return "el monto debe ser mayor a 0.";
  return null;
}

export function analizar(d, dPrev, presupuestos, metas, moneda = "S/", proyeccion = null, hoy = hoyISO()) {
  const f = (v) => fmt(v, moneda);
  const [ingresos, gastos, saldo] = totales(d);
  const diag = [];
  const rec = [];

  if (ingresos === 0) {
    diag.push(["info", "No hay ingresos registrados en este periodo."]);
    rec.push("Registra tus ingresos en **Movimientos** para activar el análisis completo.");
    return [diag, rec];
  }

  const pctAhorro = (saldo / ingresos) * 100;
  if (saldo < 0) {
    diag.push(["error", `**Déficit:** gastas ${f(Math.abs(saldo))} más de lo que ganas.`]);
    rec.push("Frena los gastos no esenciales (Entretenimiento, Ropa y Otros) hasta equilibrar tu saldo.");
  } else if (pctAhorro < 20) {
    diag.push(["warning", `**Ahorro bajo (${pctAhorro.toFixed(1)}%):** lo recomendable es ahorrar al menos el 20%.`]);
    rec.push(`Reduce tus gastos en ${f(ingresos * 0.2 - saldo)} para llegar al 20% de ahorro.`);
  } else {
    diag.push(["success", `**Salud financiera estable:** ahorras el ${pctAhorro.toFixed(1)}% de tus ingresos.`]);
    rec.push("Mantén el ritmo: separa tu ahorro apenas recibas tu ingreso.");
  }

  const b = desglose503020(d);
  const porCat = gastoPorCategoria(d);
  const mapaCat = Object.fromEntries(porCat);
  if (b.necesidades > 50) {
    const nec = porCat.filter(([c]) => NECESIDADES.has(c));
    const mayor = nec.length ? nec[0][0] : "tus gastos básicos";
    diag.push(["warning", `**Necesidades al ${b.necesidades.toFixed(1)}%** de tu ingreso (ideal: hasta 50%).`]);
    rec.push(`Revisa **${mayor}**, tu mayor gasto esencial. En **Compras inteligentes** puedes comparar precios.`);
  }
  if (b.deseos > 30) {
    diag.push(["warning", `**Deseos al ${b.deseos.toFixed(1)}%** de tu ingreso (ideal: hasta 30%).`]);
    rec.push(`Recorta ${f((ingresos * (b.deseos - 30)) / 100)} en deseos para volver al 30%.`);
  }

  const mesesUnicos = new Set((d || []).map((m) => String(m.fecha || "").slice(0, 7)).filter(Boolean));
  if (presupuestos && Object.keys(presupuestos).length && mesesUnicos.size === 1) {
    const est = estadoPresupuestos(d, presupuestos);
    for (const fila of est.filter((x) => x.pct > 1)) {
      diag.push(["error", `**Presupuesto superado en ${fila.categoria}:** ${f(fila.gastado)} de ${f(fila.limite)} (+${f(-fila.restante)}).`]);
    }
    for (const fila of est.filter((x) => x.pct >= 0.85 && x.pct <= 1)) {
      diag.push(["warning", `**${fila.categoria} al ${(fila.pct * 100).toFixed(0)}%** de su presupuesto; quedan ${f(fila.restante)}.`]);
    }
    if (est.some((x) => x.pct > 1)) {
      rec.push("Mueve presupuesto desde categorías con margen o pausa los gastos de las categorías superadas.");
    }
  }

  if (mapaCat.Entretenimiento && mapaCat.Entretenimiento / ingresos > 0.15) {
    rec.push(`Si reduces Entretenimiento a la mitad, sumarías ${f(mapaCat.Entretenimiento / 2)} a tu ahorro.`);
  }

  if (dPrev && dPrev.length) {
    const [, gastosPrev] = totales(dPrev);
    if (gastosPrev > 0) {
      const varPct = ((gastos - gastosPrev) / gastosPrev) * 100;
      if (varPct > 10) {
        const prevCat = Object.fromEntries(gastoPorCategoria(dPrev));
        const subidas = porCat
          .map(([c, v]) => [c, v - (prevCat[c] || 0)])
          .sort((a, b) => b[1] - a[1]);
        const detalle = subidas.length && subidas[0][1] > 0 ? ` Lo que más subió: **${subidas[0][0]}** (+${f(subidas[0][1])}).` : "";
        diag.push(["warning", `**Tus gastos subieron ${varPct.toFixed(0)}%** respecto al mes anterior.${detalle}`]);
      } else if (varPct < -5) {
        diag.push(["success", `**Bien:** tus gastos bajaron ${Math.abs(varPct).toFixed(0)}% respecto al mes anterior.`]);
      }
    }
  }

  if (proyeccion && proyeccion.proyectado > ingresos) {
    diag.push(["warning", `**A este ritmo** terminarías el mes gastando ${f(proyeccion.proyectado)}, más que tus ingresos.`]);
    rec.push(`Para no pasarte, gasta como máximo ${f(proyeccion.disponibleDia)} por día lo que queda del mes.`);
  }

  const ahorroMensual = saldo / Math.max(mesesUnicos.size, 1);
  if (!metas || !metas.length) {
    rec.push("Crea una meta de ahorro en **Metas** para saber cuánto apartar cada mes.");
  } else {
    for (const m of avanceMetas(metas, ahorroMensual, hoy)) {
      if (m.falta <= 0) {
        diag.push(["success", `**${m.nombre}:** ¡meta completada!`]);
      } else if (m.aTiempo === false) {
        diag.push([
          "warning",
          `**${m.nombre}:** para llegar a tiempo necesitas ${f(m.necesarioMes)} al mes; hoy ahorras ${f(Math.max(ahorroMensual, 0))}.`,
        ]);
      } else if (m.mesesEstimados) {
        diag.push(["info", `**${m.nombre}:** a tu ritmo la completarás en **${m.mesesEstimados.toFixed(1)} meses**.`]);
      }
    }
  }
  return [diag, rec];
}

export function contextoFinanciero(d, etiqueta, presupuestos, metas, moneda = "S/") {
  const f = (v) => fmt(v, moneda);
  const [ingresos, gastos, saldo] = totales(d);
  const b = desglose503020(d) || { necesidades: 0, deseos: 0, ahorro: 0 };
  const lineas = [
    `Periodo: ${etiqueta}`,
    `Ingresos: ${f(ingresos)} | Gastos: ${f(gastos)} | Saldo: ${f(saldo)}`,
    `Distribución 50/30/20: necesidades ${b.necesidades.toFixed(1)}%, deseos ${b.deseos.toFixed(1)}%, ahorro ${b.ahorro.toFixed(1)}%`,
    `Gastos por categoría: ${gastoPorCategoria(d).map(([c, v]) => `${c} ${f(v)}`).join(", ")}`,
  ];
  if (presupuestos && Object.keys(presupuestos).length) {
    lineas.push(`Presupuestos mensuales: ${Object.entries(presupuestos).map(([c, v]) => `${c} ${f(v)}`).join(", ")}`);
  }
  if (metas && metas.length) {
    lineas.push(`Metas: ${metas.map((m) => `${m.nombre}: ${f(m.ahorrado)} de ${f(m.objetivo)}`).join("; ")}`);
  }
  return lineas.join("\n");
}

export function sugerirPresupuestos(movs, periodo, modo = "historial") {
  const prom = promediosMensuales(movs, periodo) || promediosMensuales(movs, "9999-99");
  if (!prom) return {};
  const porCat = prom.porCategoria;
  if (modo === "historial") {
    const out = {};
    for (const [c, v] of Object.entries(porCat)) {
      if (v > 0) out[c] = Math.round(v / 10) * 10;
    }
    return out;
  }
  const sugerido = {};
  for (const [grupo, share] of [[NECESIDADES, 0.5], [DESEOS, 0.3]]) {
    const sub = Object.entries(porCat).filter(([c]) => grupo.has(c));
    const total = sub.reduce((s, [, v]) => s + v, 0);
    const bolsa = prom.ingresos * share;
    for (const [c, v] of sub) {
      const prop = total ? v / total : 1 / Math.max(sub.length, 1);
      sugerido[c] = Math.round((bolsa * prop) / 10) * 10;
    }
  }
  return sugerido;
}

export function datosEjemplo(hoy = hoyISO()) {
  const h = fechaDesdeISO(hoy) || new Date();
  const plantilla = [
    [1, "Ingreso", "Salario", 2500.0, "Sueldo mensual"],
    [2, "Gasto", "Vivienda", 700.0, "Alquiler (fijo)"],
    [3, "Gasto", "Transporte", 180.0, "Pasajes del mes"],
    [5, "Gasto", "Alimentación", 320.0, "Mercado"],
    [10, "Gasto", "Servicios", 89.0, "Internet y celular (fijo)"],
    [12, "Gasto", "Salud", 80.0, "Farmacia"],
    [15, "Gasto", "Entretenimiento", 250.0, "Salidas y streaming"],
    [18, "Gasto", "Alimentación", 210.0, "Comidas fuera"],
    [20, "Gasto", "Otros", 120.0, "Gastos varios"],
  ];
  const factorPorMes = { 2: 0.9, 1: 1.0, 0: 1.4 };
  const medios = {
    Salario: "Transferencia", Freelance: "Yape", Vivienda: "Transferencia", Servicios: "Tarjeta de débito",
    Transporte: "Efectivo", Alimentación: "Yape", Salud: "Tarjeta de débito",
    Entretenimiento: "Tarjeta de crédito", Ropa: "Tarjeta de crédito", Otros: "Efectivo",
  };
  const movs = [];
  let nextId = 1;

  for (const atras of [2, 1, 0]) {
    const [anio, mes] = desplazarMes(h.getFullYear(), h.getMonth() + 1, -atras);
    const tope = atras === 0 ? h.getDate() : new Date(anio, mes, 0).getDate();
    const put = (dia, tipo, cat, monto, desc) => {
      const f = `${anio}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, tope)).padStart(2, "0")}`;
      movs.push({ id: nextId++, fecha: f, tipo, categoria: cat, monto, descripcion: desc, medio: medios[cat] || "Efectivo" });
    };
    for (const [dia, tipo, cat, monto, desc] of plantilla) {
      const factor = DESEOS.has(cat) || cat === "Alimentación" ? factorPorMes[atras] : 1.0;
      put(dia, tipo, cat, Math.round(monto * factor * 100) / 100, desc);
    }
    if (atras === 1) put(22, "Ingreso", "Freelance", 400.0, "Proyecto extra");
    if (atras === 2) put(25, "Gasto", "Ropa", 160.0, "Zapatillas");
  }

  const mesActual = hoy.slice(0, 7);
  const proxJulio = `${h.getFullYear() + 1}-07-15`;
  return {
    movimientos: movs,
    presupuestos: {
      Alimentación: 650, Transporte: 200, Vivienda: 700, Servicios: 100,
      Salud: 100, Entretenimiento: 250, Ropa: 100, Otros: 150,
    },
    metas: [
      { id: 1, nombre: "Fondo de emergencia", icono: "health_and_safety", objetivo: 3000, ahorrado: 1200, fecha_limite: null, creada: hoy },
      { id: 2, nombre: "Viaje de vacaciones", icono: "flight", objetivo: 1800, ahorrado: 450, fecha_limite: proxJulio, creada: hoy },
    ],
    recurrentes: [
      { id: 1, descripcion: "Alquiler", tipo: "Gasto", categoria: "Vivienda", monto: 700, dia: 2, activo: true, ultimo_mes: mesActual },
      { id: 2, descripcion: "Internet y celular", tipo: "Gasto", categoria: "Servicios", monto: 89, dia: 10, activo: true, ultimo_mes: h.getDate() >= 10 ? mesActual : null },
      { id: 3, descripcion: "Netflix", tipo: "Gasto", categoria: "Entretenimiento", monto: 35, dia: 28, activo: true, ultimo_mes: null },
    ],
    lista: [
      ["Arroz 1kg", 2], ["Aceite vegetal", 1], ["Leche", 6], ["Huevos", 1], ["Azúcar 1kg", 1],
    ],
  };
}

export function inlineMarkdown(texto) {
  let s = escHtml(texto);
  s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return s;
}

export function renderMarkdown(md) {
  const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inList = null;
  let inTable = false;

  const closeList = () => {
    if (inList) {
      out.push(inList === "ol" ? "</ol>" : "</ul>");
      inList = null;
    }
  };
  const closeTable = () => {
    if (inTable) {
      out.push("</tbody></table></div>");
      inTable = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimRight();
    const trim = line.trim();
    if (!trim) {
      closeList();
      closeTable();
      continue;
    }

    if (trim.startsWith("|") && trim.endsWith("|")) {
      closeList();
      const cells = trim.slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        const nextLine = (lines[i + 1] || "").trim();
        const isHeader = nextLine.startsWith("|") && nextLine.replace(/[|\s:-]/g, "") === "";
        out.push('<div class="md-table-wrap"><table class="md-table">');
        if (isHeader) {
          out.push(`<thead><tr>${cells.map((c) => `<th>${inlineMarkdown(c)}</th>`).join("")}</tr></thead><tbody>`);
          inTable = true;
          continue;
        }
        out.push("<tbody>");
        inTable = true;
      }
      out.push(`<tr>${cells.map((c) => `<td>${inlineMarkdown(c)}</td>`).join("")}</tr>`);
      continue;
    }
    closeTable();

    const hm = trim.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      closeList();
      const lvl = Math.min(hm[1].length + 2, 6);
      out.push(`<h${lvl}>${inlineMarkdown(hm[2])}</h${lvl}>`);
      continue;
    }

    const ulm = trim.match(/^[-*]\s+(.+)$/);
    if (ulm) {
      if (inList !== "ul") {
        closeList();
        out.push("<ul>");
        inList = "ul";
      }
      out.push(`<li>${inlineMarkdown(ulm[1])}</li>`);
      continue;
    }

    const olm = trim.match(/^\d+\.\s+(.+)$/);
    if (olm) {
      if (inList !== "ol") {
        closeList();
        out.push("<ol>");
        inList = "ol";
      }
      out.push(`<li>${inlineMarkdown(olm[1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${inlineMarkdown(trim)}</p>`);
  }
  closeList();
  closeTable();
  return out.join("\n");
}
