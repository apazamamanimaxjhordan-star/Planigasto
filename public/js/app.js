import { MODELO_CLAUDE, PAISES, TODO } from "./config.js";
import * as an from "./analisis.js";
import * as db from "./db.js";
import * as ui from "./ui.js";
import * as pInicio from "./pages/inicio.js";
import * as pMovimientos from "./pages/movimientos.js";
import * as pPlan from "./pages/plan.js";
import * as pCompras from "./pages/compras.js";
import * as pAsistente from "./pages/asistente.js";
import * as pAjustes from "./pages/ajustes.js";

const MENU = [
  ["inicio", "Inicio", "home"],
  ["movimientos", "Movimientos", "receipt_long"],
  ["plan", "Presupuestos y metas", "savings"],
  ["compras", "Compras", "shopping_cart"],
  ["asistente", "Asistente", "smart_toy"],
  ["ajustes", "Ajustes", "settings"],
];

const PAGINAS = {
  inicio: pInicio,
  movimientos: pMovimientos,
  plan: pPlan,
  compras: pCompras,
  asistente: pAsistente,
  ajustes: pAjustes,
};

let paginaActual = "inicio";
let subActual = null;
let periodoActual = an.hoyISO().slice(0, 7);
let estadoIA = { activa: false, modoSimulado: false, baseUrl: "", timeoutMs: 90000, modeloDefecto: MODELO_CLAUDE };
let autoInicioHecho = false;

function abrirModalCuenta() {
  const html = `
    <div class="pills" id="auth-tabs">
      <button type="button" class="pill active" data-t="login">Ingresar</button>
      <button type="button" class="pill" data-t="signup">Crear cuenta</button>
    </div>
    <p class="caption">Sincroniza tus datos en la nube con Supabase Auth desde cualquier dispositivo.</p>
    <div class="field"><label>Correo</label><input id="auth-email" type="email" class="input" placeholder="tu@correo.com"></div>
    <div class="field"><label>Contraseña</label><input id="auth-pass" type="password" class="input" placeholder="Mínimo 6 caracteres"></div>
    <div class="field hidden" id="auth-pass2-wrap"><label>Repite la contraseña</label><input id="auth-pass2" type="password" class="input"></div>
    <button type="button" class="btn btn-primary btn-block" id="auth-submit"><span class="ms">login</span> Ingresar</button>
  `;
  ui.abrirModal("Cuenta en la nube", html, (body, cerrar) => {
    let modo = "login";
    const wrap2 = body.querySelector("#auth-pass2-wrap");
    const btn = body.querySelector("#auth-submit");
    body.querySelectorAll("#auth-tabs .pill").forEach((p) => {
      p.onclick = () => {
        modo = p.dataset.t;
        body.querySelectorAll("#auth-tabs .pill").forEach((x) => x.classList.toggle("active", x === p));
        wrap2.classList.toggle("hidden", modo === "login");
        btn.innerHTML = modo === "login" ? `<span class="ms">login</span> Ingresar` : `<span class="ms">person_add</span> Crear cuenta`;
      };
    });
    btn.onclick = async () => {
      const correo = body.querySelector("#auth-email").value.trim();
      const pass = body.querySelector("#auth-pass").value;
      const pass2 = body.querySelector("#auth-pass2").value;
      if (!correo || !pass) return ui.toast("Completa correo y contraseña.", "error");
      if (modo === "signup" && pass !== pass2) return ui.toast("Las contraseñas no coinciden.", "error");
      btn.disabled = true;
      try {
        if (modo === "login") {
          await db.ingresar(correo, pass);
          ui.toast("Sesión iniciada.");
          cerrar();
          await renderApp();
        } else {
          const r = await db.registrar(correo, pass);
          if (r.confirmado) {
            ui.toast("Cuenta creada e iniciada.");
            cerrar();
            await renderApp();
          } else {
            ui.toast("Te enviamos un correo para confirmar tu cuenta.");
            cerrar();
          }
        }
      } catch (err) {
        ui.toast(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    };
  });
}

function abrirModalRegistro(moneda) {
  const html = ui.formularioMovimientoHtml("dlg", moneda);
  ui.abrirModal("Registrar movimiento", html, (body, cerrar) => {
    ui.enlazarFormularioMovimiento(body, "dlg", moneda, async () => {
      cerrar();
      await renderApp();
    });
  });
}

async function llamarIA(accion, payload) {
  const aj = db.estado().ajustes;
  const r = await fetch("/api/ia", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      accion,
      apiKey: aj.api_key || "",
      modelo: aj.modelo || "",
      ...payload,
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Error ${r.status} al consultar la IA.`);
  return data;
}

function construirContexto() {
  const est = db.estado();
  const hoy = an.hoyISO();
  const df = est.movimientos || [];
  const d = periodoActual === TODO ? df : df.filter((m) => m.fecha.startsWith(periodoActual));
  const dPrev = periodoActual === TODO ? null : df.filter((m) => m.fecha.startsWith(an.mesAnterior(periodoActual)));
  const etiqueta = periodoActual === TODO ? TODO : an.etiquetaMes(periodoActual);
  const aj = est.ajustes;
  const paisInfo = PAISES[aj.pais] || PAISES.OT;
  const moneda = aj.moneda || paisInfo.moneda || "S/";
  const iaActiva = Boolean(estadoIA.activa || (aj.api_key && !aj.api_key.startsWith("AIza")));

  return {
    df,
    d,
    dPrev,
    periodo: periodoActual,
    etiqueta,
    esMes: periodoActual !== TODO,
    esMesActual: periodoActual === hoy.slice(0, 7),
    hoy,
    ajustes: aj,
    moneda,
    presupuestos: est.presupuestos || {},
    metas: est.metas || [],
    recurrentes: est.recurrentes || [],
    estadoIA,
    iaActiva,
    llamarIA,
    abrirCuenta: abrirModalCuenta,
    ir: (pag, sub = null) => {
      paginaActual = pag;
      subActual = sub;
      cerrarMenuMovil();
      renderApp();
    },
    refrescar: () => renderApp(),
  };
}

function pintarSidebar(ctx) {
  const sel = document.getElementById("sel-periodo");
  const mesHoy = ctx.hoy.slice(0, 7);
  const meses = [...new Set([...ctx.df.map((m) => m.fecha.slice(0, 7)).filter(Boolean), mesHoy])].sort().reverse();
  if (periodoActual !== TODO && !meses.includes(periodoActual)) periodoActual = mesHoy;
  sel.innerHTML = [...meses, TODO]
    .map((p) => `<option value="${an.escHtml(p)}" ${p === periodoActual ? "selected" : ""}>${an.escHtml(p === TODO ? TODO : an.etiquetaMes(p))}</option>`)
    .join("");
  sel.onchange = () => {
    periodoActual = sel.value;
    renderApp();
  };

  const nav = document.getElementById("sidebar-nav");
  nav.innerHTML = MENU.map(([id, tit, ico]) => `
    <button type="button" class="nav-item ${paginaActual === id ? "active" : ""}" data-nav="${id}">
      <span class="ms">${ico}</span><span>${an.escHtml(tit)}</span>
    </button>
  `).join("");
  nav.querySelectorAll(".nav-item").forEach((b) => {
    b.onclick = () => {
      paginaActual = b.dataset.nav;
      subActual = null;
      cerrarMenuMovil();
      renderApp();
    };
  });

  const pais = PAISES[ctx.ajustes.pais] || PAISES.OT;
  const lugar = ctx.ajustes.ciudad ? `${ctx.ajustes.ciudad}, ${pais.nombre}` : pais.nombre;
  document.getElementById("sidebar-status").innerHTML = `
    <div class="status-row"><span class="ms">location_on</span><span>${an.escHtml(lugar)}, ${an.escHtml(ctx.moneda)}</span></div>
    <div class="status-row"><span class="ms">smart_toy</span><span>IA ${ctx.iaActiva ? "activa" : "sin configurar"}</span></div>
  `;

  const authEl = document.getElementById("sidebar-auth");
  if (db.enNube()) {
    authEl.innerHTML = `
      <div class="caption" style="margin:0">Sesión: ${an.escHtml(db.usuario().email)}</div>
      <button type="button" class="btn btn-ghost btn-sm" id="btn-logout"><span class="ms">logout</span> Cerrar sesión</button>
    `;
    authEl.querySelector("#btn-logout").onclick = async () => {
      await db.cerrarSesion();
      ui.toast("Sesión cerrada.");
      renderApp();
    };
  } else {
    authEl.innerHTML = `<button type="button" class="btn btn-sm btn-block" id="btn-login"><span class="ms">cloud</span> Sincronizar cuenta</button>`;
    authEl.querySelector("#btn-login").onclick = abrirModalCuenta;
  }

  document.getElementById("btn-registrar").onclick = () => abrirModalRegistro(ctx.moneda);
  document.getElementById("btn-reg-mobile").onclick = () => abrirModalRegistro(ctx.moneda);
}

function cerrarMenuMovil() {
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebar-backdrop").classList.add("hidden");
}

async function renderApp() {
  const ctx = construirContexto();
  pintarSidebar(ctx);
  const cont = document.getElementById("app-content");
  const mod = PAGINAS[paginaActual] || pInicio;
  await mod.render(cont, ctx, subActual);
}

async function iniciar() {
  document.getElementById("btn-menu").onclick = () => {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebar-backdrop").classList.remove("hidden");
  };
  document.getElementById("sidebar-backdrop").onclick = cerrarMenuMovil;

  const [, iaInfo] = await Promise.all([
    db.init(),
    fetch("/api/ia").then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  if (iaInfo) estadoIA = iaInfo;

  if (!autoInicioHecho) {
    autoInicioHecho = true;
    const est = db.estado();
    const hoy = an.hoyISO();
    if (est.ajustes.auto_fijos === "1") {
      const reg = await db.registrarFijosPendientes(hoy);
      if (reg.length) ui.toast(`Registré tus fijos del mes: ${reg.join(", ")}.`, "event_repeat");
    }
    if (est.ajustes.alertas === "1" && Object.keys(est.presupuestos || {}).length && est.movimientos?.length) {
      const dMes = est.movimientos.filter((m) => m.fecha.startsWith(hoy.slice(0, 7)));
      const pasadas = an.estadoPresupuestos(dMes, est.presupuestos).filter((x) => x.pct > 1).map((x) => x.categoria);
      if (pasadas.length) ui.toast(`Este mes te pasaste del presupuesto en ${an.enumerar(pasadas)}.`, "warning");
    }
  }

  await renderApp();
}

iniciar();
