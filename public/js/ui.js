import {
  CATEGORIAS, COLOR_AMBAR, COLOR_GASTO, COLOR_INGRESO, MEDIO_DEFECTO, MEDIOS,
} from "./config.js";
import { escHtml, fmt, hoyISO } from "./analisis.js";
import * as db from "./db.js";

export function toast(mensaje, icono = "check_circle") {
  const cont = document.getElementById("toast-container");
  if (!cont) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<span class="ms">${escHtml(icono)}</span><span>${escHtml(mensaje)}</span>`;
  cont.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

export function barraHtml(etiqueta, valor, total, derecha = "", color = null) {
  const pct = total ? valor / total : 0;
  let col = color;
  if (!col) col = pct < 0.85 ? COLOR_INGRESO : pct <= 1 ? COLOR_AMBAR : COLOR_GASTO;
  const w = Math.min(Math.max(pct, 0), 1) * 100;
  return `
    <div class="pb">
      <div class="pb-top"><span>${escHtml(etiqueta)}</span><span>${escHtml(derecha)}</span></div>
      <div class="pb-track"><div class="pb-fill" style="width:${w.toFixed(1)}%;background:${col}"></div></div>
    </div>
  `;
}

export function alertaHtml(tipo, htmlContenido, icono = null) {
  const defIco = { error: "error", warning: "warning", success: "check_circle", info: "info" }[tipo] || "info";
  return `<div class="alert ${tipo}"><span class="ms">${icono || defIco}</span><div>${htmlContenido}</div></div>`;
}

export function encabezadoHtml(titulo, subtituloHtml = "") {
  return `
    <div class="enc">
      <h1 class="enc-titulo">${escHtml(titulo)}</h1>
      ${subtituloHtml ? `<div class="enc-sub">${subtituloHtml}</div>` : ""}
    </div>
  `;
}

export function abrirModal(titulo, cuerpoHtml, alMontar) {
  const root = document.getElementById("modal-root");
  root.classList.remove("hidden");
  root.innerHTML = `
    <div class="modal-card">
      <div class="modal-head">
        <h3>${escHtml(titulo)}</h3>
        <button type="button" class="icon-btn" id="modal-cerrar" aria-label="Cerrar"><span class="ms">close</span></button>
      </div>
      <div id="modal-body">${cuerpoHtml}</div>
    </div>
  `;
  const cerrar = () => {
    root.classList.add("hidden");
    root.innerHTML = "";
  };
  root.querySelector("#modal-cerrar").onclick = cerrar;
  root.onclick = (e) => {
    if (e.target === root) cerrar();
  };
  alMontar(root.querySelector("#modal-body"), cerrar);
}

export function formularioMovimientoHtml(prefijo, moneda, ultimoMedio = MEDIO_DEFECTO) {
  return `
    <div class="pills" id="${prefijo}-tipo-pills">
      <button type="button" class="pill active" data-tipo="Gasto">Gasto</button>
      <button type="button" class="pill" data-tipo="Ingreso">Ingreso</button>
    </div>
    <div class="grid-2">
      <div class="field">
        <label>Monto (${escHtml(moneda)})</label>
        <input type="number" step="0.01" min="0.01" class="input" id="${prefijo}-monto" placeholder="0.00">
      </div>
      <div class="field">
        <label>Categoría</label>
        <select class="input" id="${prefijo}-cat">
          ${CATEGORIAS.Gasto.map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label>Fecha</label>
        <input type="date" class="input" id="${prefijo}-fecha" value="${hoyISO()}">
      </div>
      <div class="field">
        <label>Descripción</label>
        <input type="text" class="input" id="${prefijo}-desc" placeholder="Ej. almuerzo, pasaje, sueldo…">
      </div>
    </div>
    <div class="field">
      <label>Medio de pago</label>
      <div class="pills" id="${prefijo}-medio-pills">
        ${MEDIOS.map((m) => `<button type="button" class="pill ${m === ultimoMedio ? "active" : ""}" data-medio="${escHtml(m)}">${escHtml(m)}</button>`).join("")}
      </div>
    </div>
    <button type="button" class="btn btn-primary" id="${prefijo}-guardar">
      <span class="ms">save</span> Guardar movimiento
    </button>
  `;
}

export function enlazarFormularioMovimiento(raiz, prefijo, moneda, onGuardado) {
  let tipo = "Gasto";
  let medio = localStorage.getItem("ultimo_medio") || MEDIO_DEFECTO;
  const selCat = raiz.querySelector(`#${prefijo}-cat`);
  const btnGuardar = raiz.querySelector(`#${prefijo}-guardar`);

  raiz.querySelectorAll(`#${prefijo}-tipo-pills .pill`).forEach((btn) => {
    btn.onclick = () => {
      tipo = btn.dataset.tipo;
      raiz.querySelectorAll(`#${prefijo}-tipo-pills .pill`).forEach((b) => b.classList.toggle("active", b === btn));
      selCat.innerHTML = CATEGORIAS[tipo].map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join("");
    };
  });

  raiz.querySelectorAll(`#${prefijo}-medio-pills .pill`).forEach((btn) => {
    btn.onclick = () => {
      medio = btn.dataset.medio;
      raiz.querySelectorAll(`#${prefijo}-medio-pills .pill`).forEach((b) => b.classList.toggle("active", b === btn));
    };
  });

  btnGuardar.onclick = async () => {
    const monto = Number(raiz.querySelector(`#${prefijo}-monto`).value);
    const fecha = raiz.querySelector(`#${prefijo}-fecha`).value || hoyISO();
    const categoria = selCat.value;
    const descripcion = raiz.querySelector(`#${prefijo}-desc`).value.trim();
    if (!monto || monto <= 0) {
      toast("Ingresa un monto mayor a 0.", "error");
      return;
    }
    btnGuardar.disabled = true;
    try {
      await db.agregarMovimientos([{ fecha, tipo, categoria, monto, descripcion, medio }]);
      localStorage.setItem("ultimo_medio", medio);
      toast(`${tipo} de ${fmt(monto, moneda)} guardado.`);
      onGuardado();
    } catch (err) {
      toast(err.message || "Error al guardar", "error");
    } finally {
      btnGuardar.disabled = false;
    }
  };
}

export function dibujarGrafico(canvas, configChart) {
  if (!canvas || !globalThis.Chart) return null;
  if (canvas._chartInstance) canvas._chartInstance.destroy();
  const inst = new globalThis.Chart(canvas, configChart);
  canvas._chartInstance = inst;
  return inst;
}
