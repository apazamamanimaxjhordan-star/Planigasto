import { CATEGORIAS, MEDIO_DEFECTO, MEDIOS, TODAS_CATEGORIAS } from "../config.js";
import * as an from "../analisis.js";
import * as db from "../db.js";
import * as ui from "../ui.js";

const EJEMPLO_RAPIDO = "almuerzo 15.50\ntaxi 12 ayer con yape\nnetflix 35 tarjeta\nsueldo 2500 01/12";
let filasRapidas = null;

function descargarArchivo(nombre, contenido, mime) {
  const blob = new Blob([contenido], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportarExcel(vista, etiqueta, moneda, nombreBase) {
  if (!globalThis.XLSX) {
    ui.toast("No se cargó la librería Excel; descarga el CSV.", "warning");
    return;
  }
  const wb = globalThis.XLSX.utils.book_new();
  const [ing, gas, saldo] = an.totales(vista);
  const resumenRows = [
    ["Planificador de Gastos", etiqueta],
    [],
    ["Ingresos", ing],
    ["Gastos", gas],
    ["Saldo", saldo],
    [],
    ["Gastos por categoría", "Monto"],
    ...an.gastoPorCategoria(vista),
    [],
    ["Por medio de pago", "Monto"],
    ...an.gastoPorMedio(vista),
  ];
  const wsRes = globalThis.XLSX.utils.aoa_to_sheet(resumenRows);
  globalThis.XLSX.utils.book_append_sheet(wb, wsRes, "Resumen");

  const movRows = vista.map((m) => ({
    Fecha: m.fecha,
    Tipo: m.tipo,
    Categoría: m.categoria,
    Descripción: m.descripcion,
    "Medio de pago": m.medio,
    [`Monto (${moneda})`]: m.monto,
  }));
  const wsMov = globalThis.XLSX.utils.json_to_sheet(movRows);
  globalThis.XLSX.utils.book_append_sheet(wb, wsMov, "Movimientos");
  globalThis.XLSX.writeFile(wb, `${nombreBase}.xlsx`);
}

function renderHistorial(cont, ctx) {
  let busq = "";
  let fTipo = "";
  let fCat = "";
  let fMedio = "";

  cont.innerHTML = `
    <div class="hoja">
      <p class="caption">Mostrando <b>${an.escHtml(ctx.etiqueta)}</b>. Edita cualquier fila, agrega filas nuevas o elimínalas, y pulsa <b>Guardar cambios</b>.</p>
      <div class="grid-2" style="margin-bottom:8px">
        <input type="text" class="input" id="mov-busq" placeholder="Buscar por descripción o categoría">
        <div class="grid-3">
          <select class="input" id="mov-tipo"><option value="">Todos los tipos</option><option>Gasto</option><option>Ingreso</option></select>
          <select class="input" id="mov-cat"><option value="">Todas las categorías</option>${TODAS_CATEGORIAS.map((c) => `<option>${an.escHtml(c)}</option>`).join("")}</select>
          <select class="input" id="mov-medio"><option value="">Todos los medios</option>${MEDIOS.map((m) => `<option>${an.escHtml(m)}</option>`).join("")}</select>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th>Monto (${an.escHtml(ctx.moneda)})</th><th>Descripción</th><th>Medio</th><th></th></tr></thead>
          <tbody id="mov-tbody"></tbody>
        </table>
      </div>
      <div class="row" style="margin-top:8px;justify-content:space-between">
        <div class="row">
          <button type="button" class="btn btn-sm" id="mov-add-row"><span class="ms">add</span> Fila</button>
          <button type="button" class="btn btn-primary btn-sm" id="mov-save" disabled><span class="ms">save</span> Guardar cambios</button>
          <button type="button" class="btn btn-sm" id="mov-discard" disabled><span class="ms">undo</span> Descartar</button>
        </div>
        <div class="row">
          <button type="button" class="btn btn-sm" id="mov-xlsx"><span class="ms">table_view</span> Excel</button>
          <button type="button" class="btn btn-sm" id="mov-csv"><span class="ms">download</span> CSV</button>
        </div>
      </div>
      <div class="caption" id="mov-info"></div>
    </div>
  `;

  let borrador = ctx.d.map((m) => ({ ...m }));
  let sucios = false;

  const obtenerVista = () =>
    borrador.filter((m) => {
      if (busq) {
        const t = busq.toLowerCase();
        if (!`${m.descripcion} ${m.categoria}`.toLowerCase().includes(t)) return false;
      }
      if (fTipo && m.tipo !== fTipo) return false;
      if (fCat && m.categoria !== fCat) return false;
      if (fMedio && m.medio !== fMedio) return false;
      return true;
    });

  const btnSave = cont.querySelector("#mov-save");
  const btnDisc = cont.querySelector("#mov-discard");
  const infoEl = cont.querySelector("#mov-info");
  const tbody = cont.querySelector("#mov-tbody");

  const pintar = () => {
    const vista = obtenerVista();
    btnSave.disabled = !sucios;
    btnDisc.disabled = !sucios;
    const [ing, gas] = an.totales(vista);
    infoEl.textContent = sucios
      ? "Tienes cambios sin guardar."
      : `${vista.length} movimientos. Ingresos ${an.fmt(ing, ctx.moneda)}, gastos ${an.fmt(gas, ctx.moneda)}.`;

    tbody.innerHTML = vista.length
      ? vista
          .map((m, idx) => {
            const key = m.id ?? `new_${idx}`;
            return `<tr data-key="${key}">
              <td><input type="date" class="input-cell" data-f="fecha" value="${an.escHtml(m.fecha)}"></td>
              <td><select class="input-cell" data-f="tipo">${["Gasto", "Ingreso"].map((t) => `<option ${m.tipo === t ? "selected" : ""}>${t}</option>`).join("")}</select></td>
              <td><select class="input-cell" data-f="categoria">${TODAS_CATEGORIAS.map((c) => `<option ${m.categoria === c ? "selected" : ""}>${an.escHtml(c)}</option>`).join("")}</select></td>
              <td><input type="number" step="0.01" min="0.01" class="input-cell" data-f="monto" value="${m.monto}"></td>
              <td><input type="text" class="input-cell" data-f="descripcion" value="${an.escHtml(m.descripcion)}"></td>
              <td><select class="input-cell" data-f="medio">${MEDIOS.map((med) => `<option ${m.medio === med ? "selected" : ""}>${an.escHtml(med)}</option>`).join("")}</select></td>
              <td><button type="button" class="icon-btn btn-del-row" title="Eliminar"><span class="ms">delete</span></button></td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="7" class="caption" style="text-align:center;padding:16px">Sin movimientos que mostrar.</td></tr>`;

    tbody.querySelectorAll("tr[data-key]").forEach((tr) => {
      const k = tr.dataset.key;
      const obj = k.startsWith("new_") ? vista[Number(k.slice(4))] : borrador.find((x) => String(x.id) === k);
      tr.querySelectorAll("[data-f]").forEach((el) => {
        el.onchange = () => {
          obj[el.dataset.f] = el.dataset.f === "monto" ? Number(el.value) : el.value;
          sucios = true;
          btnSave.disabled = false;
          btnDisc.disabled = false;
          infoEl.textContent = "Tienes cambios sin guardar.";
        };
      });
      tr.querySelector(".btn-del-row").onclick = () => {
        borrador = borrador.filter((x) => x !== obj);
        sucios = true;
        pintar();
      };
    });
  };

  cont.querySelector("#mov-busq").oninput = (e) => { busq = e.target.value.trim(); pintar(); };
  cont.querySelector("#mov-tipo").onchange = (e) => { fTipo = e.target.value; pintar(); };
  cont.querySelector("#mov-cat").onchange = (e) => { fCat = e.target.value; pintar(); };
  cont.querySelector("#mov-medio").onchange = (e) => { fMedio = e.target.value; pintar(); };

  cont.querySelector("#mov-add-row").onclick = () => {
    borrador.unshift({ fecha: ctx.hoy, tipo: "Gasto", categoria: "Otros", monto: 10, descripcion: "", medio: MEDIO_DEFECTO });
    sucios = true;
    pintar();
  };

  btnDisc.onclick = () => {
    borrador = ctx.d.map((m) => ({ ...m }));
    sucios = false;
    pintar();
  };

  btnSave.onclick = async () => {
    const origMap = new Map(ctx.d.map((m) => [m.id, an.normalizarFila(m)]));
    const nuevos = [];
    const actualizados = [];
    const vistos = new Set();
    for (let i = 0; i < borrador.length; i++) {
      const f = an.normalizarFila(borrador[i]);
      const err = an.validarFila(f);
      if (err) {
        ui.toast(`Fila ${i + 1}: ${err}`, "error");
        return;
      }
      if (f.id) {
        vistos.add(f.id);
        const prev = origMap.get(f.id);
        if (JSON.stringify({ ...prev, id: undefined }) !== JSON.stringify({ ...f, id: undefined })) {
          actualizados.push([f.id, f]);
        }
      } else {
        nuevos.push(f);
      }
    }
    const borrados = [...origMap.keys()].filter((id) => !vistos.has(id));
    btnSave.disabled = true;
    await db.aplicarCambiosMovimientos(nuevos, actualizados, borrados);
    ui.toast(`Guardado: ${nuevos.length} nuevos, ${actualizados.length} editados, ${borrados.length} eliminados.`);
    ctx.refrescar();
  };

  const nombre = ctx.esMes ? `movimientos_${ctx.periodo}` : "movimientos";
  cont.querySelector("#mov-xlsx").onclick = () => exportarExcel(obtenerVista(), ctx.etiqueta, ctx.moneda, nombre);
  cont.querySelector("#mov-csv").onclick = () => {
    const vista = obtenerVista();
    const cols = ["fecha", "tipo", "categoria", "monto", "descripcion", "medio"];
    const csv = [cols.join(","), ...vista.map((r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
    descargarArchivo(`${nombre}.csv`, `\ufeff${csv}`, "text/csv;charset=utf-8");
  };

  pintar();
}

function renderRapido(cont, ctx) {
  cont.innerHTML = `
    <div class="hoja">
      <p>Escribe uno o varios movimientos, <b>uno por línea</b>, como los dirías: la app detecta el monto, la fecha (<i>hoy, ayer, 05/12</i>), el tipo, la categoría y el medio de pago (<i>yape, plin, tarjeta, efectivo</i>).</p>
      <textarea id="rap-txt" class="input" rows="5" placeholder="${an.escHtml(EJEMPLO_RAPIDO)}"></textarea>
      <div class="row" style="margin-top:8px">
        <button type="button" class="btn btn-primary" id="rap-local"><span class="ms">auto_awesome</span> Interpretar</button>
        <button type="button" class="btn" id="rap-ia" ${ctx.iaActiva ? "" : `disabled title="Configura tu API Key de Claude en Ajustes o en el servidor"`}><span class="ms">psychology</span> Interpretar con IA</button>
      </div>
      <div id="rap-res"></div>
    </div>
  `;

  const txtEl = cont.querySelector("#rap-txt");
  const resEl = cont.querySelector("#rap-res");

  const pintarFilas = () => {
    if (!filasRapidas || !filasRapidas.length) {
      resEl.innerHTML = "";
      return;
    }
    resEl.innerHTML = `
      <p class="caption" style="margin-top:12px">Revisa y corrige antes de guardar:</p>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th>Monto</th><th>Descripción</th><th>Medio</th><th></th></tr></thead>
        <tbody>${filasRapidas.map((f, i) => `<tr data-i="${i}">
          <td><input type="date" class="input-cell" data-f="fecha" value="${an.escHtml(f.fecha || ctx.hoy)}"></td>
          <td><select class="input-cell" data-f="tipo">${["Gasto", "Ingreso"].map((t) => `<option ${f.tipo === t ? "selected" : ""}>${t}</option>`).join("")}</select></td>
          <td><select class="input-cell" data-f="categoria">${TODAS_CATEGORIAS.map((c) => `<option ${f.categoria === c ? "selected" : ""}>${an.escHtml(c)}</option>`).join("")}</select></td>
          <td><input type="number" step="0.01" class="input-cell" data-f="monto" value="${f.monto || ""}"></td>
          <td><input type="text" class="input-cell" data-f="descripcion" value="${an.escHtml(f.descripcion || "")}"></td>
          <td><select class="input-cell" data-f="medio">${MEDIOS.map((m) => `<option ${f.medio === m ? "selected" : ""}>${an.escHtml(m)}</option>`).join("")}</select></td>
          <td><button type="button" class="icon-btn" data-del="${i}"><span class="ms">delete</span></button></td>
        </tr>`).join("")}</tbody>
      </table></div>
      <div class="row" style="margin-top:8px">
        <button type="button" class="btn btn-primary" id="rap-guardar"><span class="ms">save</span> Guardar ${filasRapidas.length} movimiento(s)</button>
        <button type="button" class="btn" id="rap-descartar"><span class="ms">close</span> Descartar</button>
      </div>
    `;
    resEl.querySelectorAll("tr[data-i]").forEach((tr) => {
      const idx = Number(tr.dataset.i);
      tr.querySelectorAll("[data-f]").forEach((el) => {
        el.onchange = () => {
          filasRapidas[idx][el.dataset.f] = el.dataset.f === "monto" ? Number(el.value) : el.value;
        };
      });
    });
    resEl.querySelectorAll("[data-del]").forEach((b) => {
      b.onclick = () => {
        filasRapidas.splice(Number(b.dataset.del), 1);
        pintarFilas();
      };
    });
    resEl.querySelector("#rap-descartar").onclick = () => {
      filasRapidas = null;
      pintarFilas();
    };
    resEl.querySelector("#rap-guardar").onclick = async () => {
      const validas = [];
      for (let i = 0; i < filasRapidas.length; i++) {
        const f = an.normalizarFila(filasRapidas[i]);
        const err = an.validarFila(f);
        if (err) {
          ui.toast(`Fila ${i + 1}: ${err}`, "error");
          return;
        }
        validas.push(f);
      }
      await db.agregarMovimientos(validas);
      filasRapidas = null;
      txtEl.value = "";
      ui.toast(`${validas.length} movimiento(s) guardados.`);
      ctx.refrescar();
    };
  };

  cont.querySelector("#rap-local").onclick = () => {
    const lineas = txtEl.value.split(/\r?\n/).filter((l) => l.trim());
    if (!lineas.length) return;
    const ok = [];
    let ign = 0;
    for (const l of lineas) {
      const f = an.interpretarLinea(l, ctx.hoy);
      if (f) ok.push(f);
      else ign++;
    }
    filasRapidas = ok;
    if (ign) ui.toast(`${ign} línea(s) sin monto se ignoraron.`, "info");
    pintarFilas();
  };

  cont.querySelector("#rap-ia").onclick = async (e) => {
    const texto = txtEl.value.trim();
    if (!texto) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = `<span class="ms">hourglass_top</span> Interpretando…`;
    try {
      const res = await ctx.llamarIA("interpretar_movimientos", { texto, hoy: ctx.hoy, categorias: CATEGORIAS });
      filasRapidas = (res.movimientos || []).map((x) => an.normalizarFila(x)).filter((f) => !an.validarFila(f));
      pintarFilas();
    } catch (err) {
      ui.toast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span class="ms">psychology</span> Interpretar con IA`;
    }
  };

  pintarFilas();
}

function renderFormulario(cont, ctx) {
  cont.innerHTML = `<div class="hoja">${ui.formularioMovimientoHtml("pag", ctx.moneda, localStorage.getItem("ultimo_medio") || MEDIO_DEFECTO)}</div>`;
  ui.enlazarFormularioMovimiento(cont, "pag", ctx.moneda, () => ctx.refrescar());
}

function parsearCsvTexto(texto) {
  const lineas = texto.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length < 2) throw new Error("El archivo CSV no tiene filas.");
  const sep = lineas[0].includes(";") && !lineas[0].includes(",") ? ";" : ",";
  const splitRow = (line) => line.split(sep).map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"').trim());
  const rawCols = splitRow(lineas[0]).map((c) => an.normalizarTexto(c));
  const alias = {
    date: "fecha", importe: "monto", amount: "monto", valor: "monto", concepto: "descripcion",
    detalle: "descripcion", description: "descripcion", type: "tipo", category: "categoria",
    "medio de pago": "medio", metodo: "medio", "forma de pago": "medio", payment: "medio",
  };
  const cols = rawCols.map((c) => alias[c] || c);
  const idxFecha = cols.indexOf("fecha");
  const idxMonto = cols.indexOf("monto");
  if (idxFecha === -1 || idxMonto === -1) throw new Error("El archivo necesita al menos las columnas «fecha» y «monto».");

  const filas = [];
  for (let i = 1; i < lineas.length; i++) {
    const vals = splitRow(lineas[i]);
    const rec = Object.fromEntries(cols.map((c, j) => [c, vals[j] ?? ""]));
    const montoLimpio = Number(String(rec.monto).replace(/[^\d,.-]/g, "").replace(",", "."));
    let tipo = String(rec.tipo || "").trim();
    tipo = tipo ? tipo[0].toUpperCase() + tipo.slice(1).toLowerCase() : "";
    if (!CATEGORIAS[tipo]) tipo = !rec.tipo && montoLimpio > 0 ? "Ingreso" : "Gasto";
    const desc = String(rec.descripcion || "");
    let cat = String(rec.categoria || "").trim();
    if (!CATEGORIAS[tipo].includes(cat)) cat = an.adivinarCategoria(desc, tipo);
    let fecha = String(rec.fecha || "").trim().slice(0, 10);
    const dm = fecha.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (dm) {
      const anio = dm[3].length === 2 ? `20${dm[3]}` : dm[3];
      fecha = `${anio}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    }
    const medio = an.normalizarFila({ medio: rec.medio || an.adivinarMedio(desc) }).medio;
    filas.push({ fecha, tipo, categoria: cat, monto: Number.isFinite(montoLimpio) ? Math.abs(montoLimpio) : 0, descripcion: desc, medio });
  }
  return filas;
}

function renderImportar(cont, ctx) {
  cont.innerHTML = `
    <div class="hoja">
      <p>Importa un CSV exportado de esta app o de tu banco. Columnas mínimas: <b>fecha</b> y <b>monto</b>. Si no hay columna <i>tipo</i>, los montos negativos se toman como gastos y los positivos como ingresos.</p>
      <input type="file" id="imp-csv" accept=".csv,text/csv" class="input">
      <div id="imp-preview" style="margin-top:10px"></div>
    </div>
  `;
  cont.querySelector("#imp-csv").onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const prev = cont.querySelector("#imp-preview");
    try {
      const filas = parsearCsvTexto(await file.text());
      const validas = filas.map(an.normalizarFila).filter((f) => !an.validarFila(f));
      prev.innerHTML = `
        <p class="caption">Se encontraron <b>${validas.length}</b> movimiento(s) válido(s) de ${filas.length}.</p>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Categoría</th><th>Monto</th><th>Descripción</th><th>Medio</th></tr></thead>
          <tbody>${validas.slice(0, 20).map((f) => `<tr><td>${f.fecha}</td><td>${f.tipo}</td><td>${an.escHtml(f.categoria)}</td><td>${an.fmt(f.monto, ctx.moneda)}</td><td>${an.escHtml(f.descripcion)}</td><td>${an.escHtml(f.medio)}</td></tr>`).join("")}</tbody>
        </table></div>
        <button type="button" class="btn btn-primary" id="imp-btn" ${validas.length ? "" : "disabled"}><span class="ms">upload</span> Importar ${validas.length} movimiento(s)</button>
      `;
      prev.querySelector("#imp-btn").onclick = async () => {
        await db.agregarMovimientos(validas);
        ui.toast(`${validas.length} movimiento(s) importados.`);
        ctx.refrescar();
      };
    } catch (err) {
      prev.innerHTML = ui.alertaHtml("error", an.escHtml(err.message));
    }
  };
}

function renderFijos(cont, ctx) {
  const auto = ctx.ajustes.auto_fijos === "1";
  const mes = ctx.hoy.slice(0, 7);
  const fijosGasto = ctx.recurrentes.filter((r) => r.tipo === "Gasto" && r.activo).reduce((s, r) => s + Number(r.monto), 0);
  const prom = an.promediosMensuales(ctx.df, "9999-99");

  cont.innerHTML = `
    <div class="grid-3" style="margin-bottom:1rem">
      <div class="metric"><div class="metric-label">Gastos fijos al mes</div><div class="metric-val">${an.escHtml(an.fmt(fijosGasto, ctx.moneda))}</div></div>
      <div class="metric"><div class="metric-label">De tu ingreso promedio</div><div class="metric-val">${prom?.ingresos ? `${((fijosGasto / prom.ingresos) * 100).toFixed(0)}%` : "—"}</div></div>
      <div class="hoja" style="margin:0;justify-content:center">
        <label class="row" style="cursor:pointer"><input type="checkbox" id="fijos-auto" ${auto ? "checked" : ""}> <span>Registrar automáticamente</span></label>
        <div class="caption">Al abrir la app se anotan los fijos cuyo día ya llegó este mes.</div>
      </div>
    </div>
    <div class="hoja">
      <h5 class="hoja-title">Tus movimientos fijos</h5>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Descripción</th><th>Tipo</th><th>Categoría</th><th>Monto</th><th>Día</th><th>Activo</th><th>Este mes</th><th></th></tr></thead>
        <tbody id="fijos-tbody"></tbody>
      </table></div>
      <div class="row" style="margin-top:8px">
        <button type="button" class="btn btn-sm" id="fijos-add"><span class="ms">add</span> Agregar fijo</button>
        <button type="button" class="btn btn-primary btn-sm" id="fijos-save" disabled><span class="ms">save</span> Guardar</button>
        <button type="button" class="btn btn-sm" id="fijos-run"><span class="ms">playlist_add_check</span> Registrar pendientes ahora</button>
      </div>
    </div>
  `;

  cont.querySelector("#fijos-auto").onchange = async (e) => {
    await db.guardarAjustes({ auto_fijos: e.target.checked ? "1" : "0" });
    ui.toast(`Registro automático ${e.target.checked ? "activado" : "desactivado"}.`);
    ctx.refrescar();
  };

  let borrador = ctx.recurrentes.map((r) => ({ ...r }));
  let sucio = false;
  const tbody = cont.querySelector("#fijos-tbody");
  const btnSave = cont.querySelector("#fijos-save");

  const pintar = () => {
    btnSave.disabled = !sucio;
    tbody.innerHTML = borrador.length
      ? borrador
          .map(
            (r, i) => `<tr data-i="${i}">
              <td><input class="input-cell" data-f="descripcion" value="${an.escHtml(r.descripcion)}"></td>
              <td><select class="input-cell" data-f="tipo">${["Gasto", "Ingreso"].map((t) => `<option ${r.tipo === t ? "selected" : ""}>${t}</option>`).join("")}</select></td>
              <td><select class="input-cell" data-f="categoria">${TODAS_CATEGORIAS.map((c) => `<option ${r.categoria === c ? "selected" : ""}>${an.escHtml(c)}</option>`).join("")}</select></td>
              <td><input type="number" step="0.01" class="input-cell" data-f="monto" value="${r.monto}"></td>
              <td><input type="number" min="1" max="31" class="input-cell" style="max-width:65px" data-f="dia" value="${r.dia}"></td>
              <td><input type="checkbox" data-f="activo" ${r.activo ? "checked" : ""}></td>
              <td><span class="chip ${r.ultimo_mes === mes ? "ok" : ""}">${r.ultimo_mes === mes ? "Registrado" : "Pendiente"}</span></td>
              <td><button type="button" class="icon-btn" data-del="${i}"><span class="ms">delete</span></button></td>
            </tr>`,
          )
          .join("")
      : `<tr><td colspan="8" class="caption" style="text-align:center;padding:14px">Sin gastos o ingresos fijos.</td></tr>`;

    tbody.querySelectorAll("tr[data-i]").forEach((tr) => {
      const i = Number(tr.dataset.i);
      tr.querySelectorAll("[data-f]").forEach((el) => {
        el.onchange = () => {
          const f = el.dataset.f;
          borrador[i][f] = f === "activo" ? el.checked : f === "monto" || f === "dia" ? Number(el.value) : el.value;
          sucio = true;
          btnSave.disabled = false;
        };
      });
    });
    tbody.querySelectorAll("[data-del]").forEach((b) => {
      b.onclick = () => {
        borrador.splice(Number(b.dataset.del), 1);
        sucio = true;
        pintar();
      };
    });
  };

  cont.querySelector("#fijos-add").onclick = () => {
    borrador.push({ descripcion: "", tipo: "Gasto", categoria: "Servicios", monto: 50, dia: 1, activo: true, ultimo_mes: null });
    sucio = true;
    pintar();
  };

  btnSave.onclick = async () => {
    const orig = new Map(ctx.recurrentes.map((r) => [r.id, r]));
    const nuevos = [];
    const actualizados = [];
    const vistos = new Set();
    for (let i = 0; i < borrador.length; i++) {
      const r = borrador[i];
      const desc = String(r.descripcion || "").trim();
      if (!desc) return ui.toast(`Fila ${i + 1}: falta la descripción.`, "error");
      if (!CATEGORIAS[r.tipo]?.includes(r.categoria)) return ui.toast(`Fila ${i + 1}: categoría inválida para ${r.tipo}.`, "error");
      if (!(Number(r.monto) > 0)) return ui.toast(`Fila ${i + 1}: el monto debe ser mayor a 0.`, "error");
      if (!(Number(r.dia) >= 1 && Number(r.dia) <= 31)) return ui.toast(`Fila ${i + 1}: el día debe estar entre 1 y 31.`, "error");
      const limpio = { descripcion: desc, tipo: r.tipo, categoria: r.categoria, monto: Math.round(Number(r.monto) * 100) / 100, dia: Number.parseInt(r.dia, 10), activo: Boolean(r.activo) };
      if (r.id) {
        vistos.add(r.id);
        actualizados.push([r.id, limpio]);
      } else {
        nuevos.push(limpio);
      }
    }
    const borrados = [...orig.keys()].filter((id) => !vistos.has(id));
    await db.guardarRecurrentes(nuevos, actualizados, borrados, ctx.hoy);
    ui.toast("Fijos guardados.");
    ctx.refrescar();
  };

  cont.querySelector("#fijos-run").onclick = async () => {
    const hechos = await db.registrarFijosPendientes(ctx.hoy);
    ui.toast(hechos.length ? `Registrados: ${hechos.join(", ")}.` : "No había fijos pendientes hasta hoy.");
    ctx.refrescar();
  };

  pintar();
}

export function render(cont, ctx, sub = "registro") {
  const sec = ["registro", "rapido", "formulario", "importar", "fijos"].includes(sub) ? sub : "registro";
  cont.innerHTML = `
    ${ui.encabezadoHtml("Movimientos", "Anota, corrige e importa lo que ganas y gastas.")}
    <div class="seg-tabs">
      <button type="button" class="seg-btn ${sec === "registro" ? "active" : ""}" data-tab="registro"><span class="ms">table</span> Ver y editar</button>
      <button type="button" class="seg-btn ${sec === "rapido" ? "active" : ""}" data-tab="rapido"><span class="ms">bolt</span> Anotar varios</button>
      <button type="button" class="seg-btn ${sec === "formulario" ? "active" : ""}" data-tab="formulario"><span class="ms">edit</span> Formulario</button>
      <button type="button" class="seg-btn ${sec === "importar" ? "active" : ""}" data-tab="importar"><span class="ms">upload</span> Importar CSV</button>
      <button type="button" class="seg-btn ${sec === "fijos" ? "active" : ""}" data-tab="fijos"><span class="ms">event_repeat</span> Pagos fijos</button>
    </div>
    <div id="mov-sub"></div>
  `;
  cont.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => ctx.ir("movimientos", b.dataset.tab);
  });
  const subEl = cont.querySelector("#mov-sub");
  if (sec === "rapido") renderRapido(subEl, ctx);
  else if (sec === "formulario") renderFormulario(subEl, ctx);
  else if (sec === "importar") renderImportar(subEl, ctx);
  else if (sec === "fijos") renderFijos(subEl, ctx);
  else renderHistorial(subEl, ctx);
}
