import { AJUSTES_POR_DEFECTO, MEDIO_DEFECTO, SUPABASE_KEY, SUPABASE_URL } from "./config.js";
import { datosEjemplo, hoyISO } from "./analisis.js";

const STORAGE_KEY = "planificador_gastos_local_v2";
const SESSION_KEY = "planificador_sb_session_v1";

let sbClient = null;
let usuarioActual = null;
let memoria = null;

function leerLocal() {
  try {
    const bruto = localStorage.getItem(STORAGE_KEY);
    if (bruto) {
      const parsed = JSON.parse(bruto);
      return {
        ajustes: { ...AJUSTES_POR_DEFECTO, ...(parsed.ajustes || {}) },
        movimientos: Array.isArray(parsed.movimientos) ? parsed.movimientos : [],
        presupuestos: parsed.presupuestos || {},
        metas: Array.isArray(parsed.metas) ? parsed.metas : [],
        recurrentes: Array.isArray(parsed.recurrentes) ? parsed.recurrentes : [],
        lista: Array.isArray(parsed.lista) ? parsed.lista : [],
        precios: Array.isArray(parsed.precios) ? parsed.precios : [],
        nextIds: parsed.nextIds || { mov: 1, meta: 1, rec: 1 },
      };
    }
  } catch { /* fallback vacío */ }
  return {
    ajustes: { ...AJUSTES_POR_DEFECTO },
    movimientos: [],
    presupuestos: {},
    metas: [],
    recurrentes: [],
    lista: [],
    precios: [],
    nextIds: { mov: 1, meta: 1, rec: 1 },
  };
}

function guardarLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(memoria));
}

function asegurarSupabase() {
  if (sbClient) return sbClient;
  const createClient = globalThis.supabase?.createClient;
  if (!createClient) throw new Error("No se cargó el cliente de Supabase.");
  sbClient = createClient(SUPABASE_URL, SUPABASE_KEY);
  return sbClient;
}

export function enNube() {
  return Boolean(usuarioActual && sbClient);
}

export function usuario() {
  return usuarioActual;
}

export async function init() {
  memoria = leerLocal();
  try {
    if (globalThis.supabase?.createClient) {
      const c = asegurarSupabase();
      const { data } = await c.auth.getSession();
      if (data?.session?.user) {
        usuarioActual = { id: data.session.user.id, email: data.session.user.email };
        await sincronizarDesdeNube();
      }
    }
  } catch { /* sigue en modo navegador local */ }
  return memoria;
}

async function todas(tabla, orderCol = null, asc = true) {
  const c = asegurarSupabase();
  let q = c.from(tabla).select("*");
  if (orderCol) q = q.order(orderCol, { ascending: asc });
  const { data, error } = await q.limit(2000);
  if (error) throw error;
  return data || [];
}

export async function sincronizarDesdeNube() {
  if (!enNube()) return memoria;
  const [ajRows, movRows, presRows, metaRows, recRows, listaRows] = await Promise.all([
    todas("ajustes"),
    todas("movimientos", "fecha", false),
    todas("presupuestos"),
    todas("metas", "id", true),
    todas("recurrentes", "dia", true),
    todas("lista_compras", "id", true),
  ]);
  const ajustes = { ...AJUSTES_POR_DEFECTO };
  for (const f of ajRows) {
    if (f.valor !== null && f.valor !== undefined) ajustes[f.clave] = f.valor;
  }
  const presupuestos = {};
  for (const f of presRows) {
    if (Number(f.monto) > 0) presupuestos[f.categoria] = Number(f.monto);
  }
  memoria = {
    ajustes,
    movimientos: movRows.map((m) => ({
      id: m.id,
      fecha: String(m.fecha || "").slice(0, 10),
      tipo: m.tipo,
      categoria: m.categoria,
      monto: Number(m.monto),
      descripcion: m.descripcion || "",
      medio: m.medio || MEDIO_DEFECTO,
    })),
    presupuestos,
    metas: metaRows.map((m) => ({
      id: m.id,
      nombre: m.nombre,
      icono: m.icono || "flag",
      objetivo: Number(m.objetivo),
      ahorrado: Number(m.ahorrado),
      fecha_limite: m.fecha_limite ? String(m.fecha_limite).slice(0, 10) : null,
      creada: m.creada ? String(m.creada).slice(0, 10) : null,
    })),
    recurrentes: recRows.map((r) => ({
      id: r.id,
      descripcion: r.descripcion,
      tipo: r.tipo,
      categoria: r.categoria,
      monto: Number(r.monto),
      dia: Number(r.dia),
      activo: Boolean(r.activo),
      ultimo_mes: r.ultimo_mes || null,
    })),
    lista: listaRows.map((x) => [x.producto, Number(x.cantidad || 1)]),
    precios: memoria?.precios || [],
    nextIds: { mov: 1, meta: 1, rec: 1 },
  };
  return memoria;
}

export async function ingresar(correo, clave) {
  const c = asegurarSupabase();
  const { data, error } = await c.auth.signInWithPassword({ email: correo.trim(), password: clave });
  if (error) throw new Error(traducirErrorAuth(error.message));
  usuarioActual = { id: data.user.id, email: data.user.email };
  localStorage.setItem(SESSION_KEY, data.user.email);
  await sincronizarDesdeNube();
  return usuarioActual;
}

export async function registrar(correo, clave) {
  const c = asegurarSupabase();
  const { data, error } = await c.auth.signUp({ email: correo.trim(), password: clave });
  if (error) throw new Error(traducirErrorAuth(error.message));
  if (data.session?.user) {
    usuarioActual = { id: data.session.user.id, email: data.session.user.email };
    await sincronizarDesdeNube();
    return { confirmado: true };
  }
  return { confirmado: false };
}

export async function cerrarSesion() {
  try {
    if (sbClient) await sbClient.auth.signOut();
  } catch { /* ignore */ }
  usuarioActual = null;
  localStorage.removeItem(SESSION_KEY);
  memoria = leerLocal();
}

function traducirErrorAuth(msg = "") {
  if (msg.includes("Invalid login")) return "Correo o contraseña incorrectos.";
  if (msg.includes("Email not confirmed")) return "Aún no confirmas tu correo. Revisa tu bandeja o spam.";
  if (msg.includes("already registered")) return "Ese correo ya tiene una cuenta. Inicia sesión.";
  if (msg.toLowerCase().includes("rate limit")) return "Demasiados intentos seguidos. Espera unos minutos.";
  if (msg.includes("Password should")) return "La contraseña debe tener al menos 6 caracteres.";
  return msg || "No se pudo completar la operación.";
}

export function estado() {
  if (!memoria) memoria = leerLocal();
  return memoria;
}

export async function guardarAjustes(parcial) {
  memoria.ajustes = { ...memoria.ajustes, ...parcial };
  if (enNube()) {
    const filas = Object.entries(parcial).map(([clave, valor]) => ({ clave, valor: String(valor ?? "") }));
    const { error } = await sbClient.from("ajustes").upsert(filas, { onConflict: "user_id,clave" });
    if (error) throw error;
  } else {
    guardarLocal();
  }
}

export async function agregarMovimientos(filas) {
  if (!filas?.length) return;
  const limpias = filas.map((f) => ({
    fecha: String(f.fecha).slice(0, 10),
    tipo: f.tipo,
    categoria: f.categoria,
    monto: Number(f.monto),
    descripcion: f.descripcion || "",
    medio: f.medio || MEDIO_DEFECTO,
  }));
  if (enNube()) {
    const { error } = await sbClient.from("movimientos").insert(limpias);
    if (error) throw error;
    await sincronizarDesdeNube();
  } else {
    for (const f of limpias) {
      memoria.movimientos.unshift({ id: memoria.nextIds.mov++, ...f });
    }
    memoria.movimientos.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    guardarLocal();
  }
}

export async function aplicarCambiosMovimientos(nuevos, actualizados, borrados) {
  if (enNube()) {
    if (nuevos.length) {
      const { error } = await sbClient.from("movimientos").insert(nuevos.map(({ id, ...r }) => r));
      if (error) throw error;
    }
    for (const [id, f] of actualizados) {
      const { id: _, ...campos } = f;
      const { error } = await sbClient.from("movimientos").update(campos).eq("id", id);
      if (error) throw error;
    }
    if (borrados.length) {
      const { error } = await sbClient.from("movimientos").delete().in("id", borrados);
      if (error) throw error;
    }
    await sincronizarDesdeNube();
  } else {
    const setBorrar = new Set(borrados);
    memoria.movimientos = memoria.movimientos.filter((m) => !setBorrar.has(m.id));
    const mapaAct = new Map(actualizados);
    memoria.movimientos = memoria.movimientos.map((m) => (mapaAct.has(m.id) ? { ...mapaAct.get(m.id), id: m.id } : m));
    for (const f of nuevos) {
      memoria.movimientos.unshift({ ...f, id: memoria.nextIds.mov++ });
    }
    memoria.movimientos.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
    guardarLocal();
  }
}

export async function guardarPresupuestos(limites) {
  const limpios = {};
  for (const [c, m] of Object.entries(limites || {})) {
    if (Number(m) > 0) limpios[c] = Number(m);
  }
  memoria.presupuestos = limpios;
  if (enNube()) {
    await sbClient.from("presupuestos").delete().neq("user_id", "00000000-0000-0000-0000-000000000000");
    const filas = Object.entries(limpios).map(([categoria, monto]) => ({ categoria, monto }));
    if (filas.length) {
      const { error } = await sbClient.from("presupuestos").insert(filas);
      if (error) throw error;
    }
  } else {
    guardarLocal();
  }
}

export async function crearMeta(nombre, icono, objetivo, ahorrado, fechaLimite) {
  const fila = {
    nombre,
    icono: icono || "flag",
    objetivo: Number(objetivo),
    ahorrado: Number(ahorrado || 0),
    fecha_limite: fechaLimite || null,
    creada: hoyISO(),
  };
  if (enNube()) {
    const { error } = await sbClient.from("metas").insert(fila);
    if (error) throw error;
    await sincronizarDesdeNube();
  } else {
    memoria.metas.push({ id: memoria.nextIds.meta++, ...fila });
    guardarLocal();
  }
}

export async function moverAhorroMeta(metaId, monto) {
  if (enNube()) {
    const { error } = await sbClient.rpc("mover_ahorro_meta", { p_meta: Number(metaId), p_monto: Number(monto) });
    if (error) throw error;
    await sincronizarDesdeNube();
  } else {
    const m = memoria.metas.find((x) => x.id === Number(metaId));
    if (m) m.ahorrado = Math.max(0, Number(m.ahorrado) + Number(monto));
    guardarLocal();
  }
}

export async function eliminarMeta(metaId) {
  if (enNube()) {
    const { error } = await sbClient.from("metas").delete().eq("id", Number(metaId));
    if (error) throw error;
    await sincronizarDesdeNube();
  } else {
    memoria.metas = memoria.metas.filter((x) => x.id !== Number(metaId));
    guardarLocal();
  }
}

export async function guardarRecurrentes(nuevos, actualizados, borrados, hoy = hoyISO()) {
  const mes = hoy.slice(0, 7);
  const diaHoy = Number(hoy.slice(8, 10));
  if (enNube()) {
    if (nuevos.length) {
      const { error } = await sbClient.from("recurrentes").insert(
        nuevos.map((f) => ({ ...f, ultimo_mes: f.dia < diaHoy ? mes : null })),
      );
      if (error) throw error;
    }
    for (const [id, f] of actualizados) {
      const { error } = await sbClient.from("recurrentes").update(f).eq("id", id);
      if (error) throw error;
    }
    if (borrados.length) {
      const { error } = await sbClient.from("recurrentes").delete().in("id", borrados);
      if (error) throw error;
    }
    await sincronizarDesdeNube();
  } else {
    const setB = new Set(borrados);
    memoria.recurrentes = memoria.recurrentes.filter((r) => !setB.has(r.id));
    const mapaA = new Map(actualizados);
    memoria.recurrentes = memoria.recurrentes.map((r) => (mapaA.has(r.id) ? { ...r, ...mapaA.get(r.id) } : r));
    for (const f of nuevos) {
      memoria.recurrentes.push({ id: memoria.nextIds.rec++, ...f, ultimo_mes: f.dia < diaHoy ? mes : null });
    }
    memoria.recurrentes.sort((a, b) => a.dia - b.dia || a.id - b.id);
    guardarLocal();
  }
}

export async function registrarFijosPendientes(hoy = hoyISO()) {
  const mes = hoy.slice(0, 7);
  const [anio, mNum] = mes.split("-").map(Number);
  const ultimoDia = new Date(anio, mNum, 0).getDate();
  const diaHoy = Number(hoy.slice(8, 10));

  const registrados = [];
  const movs = [];
  const ids = [];
  for (const r of memoria.recurrentes || []) {
    if (!r.activo) continue;
    if (r.ultimo_mes && r.ultimo_mes >= mes) continue;
    const diaReal = Math.min(Number(r.dia), ultimoDia);
    if (diaReal > diaHoy) continue;
    movs.push({
      fecha: `${mes}-${String(diaReal).padStart(2, "0")}`,
      tipo: r.tipo,
      categoria: r.categoria,
      monto: Number(r.monto),
      descripcion: `${r.descripcion} (fijo)`,
      medio: MEDIO_DEFECTO,
    });
    ids.push(r.id);
    registrados.push(r.descripcion);
  }
  if (movs.length) {
    if (enNube()) {
      await agregarMovimientos(movs);
      await sbClient.from("recurrentes").update({ ultimo_mes: mes }).in("id", ids);
      await sincronizarDesdeNube();
    } else {
      for (const f of movs) memoria.movimientos.unshift({ id: memoria.nextIds.mov++, ...f });
      for (const r of memoria.recurrentes) {
        if (ids.includes(r.id)) r.ultimo_mes = mes;
      }
      memoria.movimientos.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
      guardarLocal();
    }
  }
  return registrados;
}

export async function guardarLista(filas) {
  const limpias = (filas || [])
    .filter(([p]) => String(p || "").trim())
    .map(([p, c]) => [String(p).trim(), Math.max(1, Number.parseInt(c, 10) || 1)]);
  memoria.lista = limpias;
  if (enNube()) {
    await sbClient.from("lista_compras").delete().neq("user_id", "00000000-0000-0000-0000-000000000000");
    if (limpias.length) {
      const { error } = await sbClient.from("lista_compras").insert(
        limpias.map(([producto, cantidad]) => ({ producto, cantidad })),
      );
      if (error) throw error;
    }
  } else {
    guardarLocal();
  }
}

export async function guardarPrecios(pais, filas) {
  if (!filas?.length) return;
  const ahora = new Date().toISOString();
  const registros = filas.map((f) => ({
    fecha: ahora,
    pais,
    consulta: f.consulta,
    tienda: f.tienda,
    nombre: f.producto,
    precio: Number(f.precio),
    url: f.url,
  }));
  memoria.precios.push(...registros);
  if (enNube()) {
    await sbClient.from("precios").insert(registros.map(({ fecha, ...r }) => r));
  } else {
    guardarLocal();
  }
}

export async function historialPrecios(pais, consulta) {
  if (enNube()) {
    const { data } = await sbClient
      .from("precios")
      .select("fecha, tienda, nombre, precio")
      .eq("pais", pais)
      .ilike("consulta", consulta)
      .order("fecha");
    return data || [];
  }
  return (memoria.precios || [])
    .filter((p) => p.pais === pais && p.consulta.toLowerCase() === consulta.toLowerCase())
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export async function consultasConHistorial(pais) {
  if (enNube()) {
    const { data } = await sbClient
      .from("precios")
      .select("consulta, fecha")
      .eq("pais", pais)
      .order("fecha", { ascending: false })
      .limit(1000);
    const vistos = new Set();
    const salida = [];
    for (const f of data || []) {
      const k = f.consulta.toLowerCase();
      if (!vistos.has(k)) {
        vistos.add(k);
        salida.push(f.consulta);
      }
    }
    return salida;
  }
  const vistos = new Set();
  const salida = [];
  for (const f of [...(memoria.precios || [])].reverse()) {
    if (f.pais !== pais) continue;
    const k = f.consulta.toLowerCase();
    if (!vistos.has(k)) {
      vistos.add(k);
      salida.push(f.consulta);
    }
  }
  return salida;
}

export async function cargarDatosEjemplo(hoy = hoyISO()) {
  const ej = datosEjemplo(hoy);
  if (enNube()) {
    for (const t of ["movimientos", "presupuestos", "metas", "recurrentes", "lista_compras"]) {
      await sbClient.from(t).delete().neq("user_id", "00000000-0000-0000-0000-000000000000");
    }
    await sbClient.from("movimientos").insert(ej.movimientos.map(({ id, ...r }) => r));
    await sbClient.from("presupuestos").insert(Object.entries(ej.presupuestos).map(([categoria, monto]) => ({ categoria, monto })));
    await sbClient.from("metas").insert(ej.metas.map(({ id, ...r }) => r));
    await sbClient.from("recurrentes").insert(ej.recurrentes.map(({ id, ...r }) => r));
    await sbClient.from("lista_compras").insert(ej.lista.map(([producto, cantidad]) => ({ producto, cantidad })));
    await sincronizarDesdeNube();
  } else {
    memoria.movimientos = ej.movimientos;
    memoria.presupuestos = ej.presupuestos;
    memoria.metas = ej.metas;
    memoria.recurrentes = ej.recurrentes;
    memoria.lista = ej.lista;
    memoria.nextIds = {
      mov: ej.movimientos.length + 1,
      meta: ej.metas.length + 1,
      rec: ej.recurrentes.length + 1,
    };
    guardarLocal();
  }
}

export async function borrarTodo() {
  if (enNube()) {
    for (const t of ["movimientos", "presupuestos", "metas", "recurrentes", "lista_compras", "precios"]) {
      await sbClient.from(t).delete().neq("user_id", "00000000-0000-0000-0000-000000000000");
    }
    await sincronizarDesdeNube();
  } else {
    memoria.movimientos = [];
    memoria.presupuestos = {};
    memoria.metas = [];
    memoria.recurrentes = [];
    memoria.lista = [];
    memoria.precios = [];
    guardarLocal();
  }
}

export function exportar() {
  return JSON.stringify(estado(), null, 2);
}
