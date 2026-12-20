import { MODELO_CLAUDE, PAISES } from "../config.js";
import * as an from "../analisis.js";
import * as db from "../db.js";
import * as ui from "../ui.js";

export function render(cont, ctx) {
  const a = ctx.ajustes;
  const paisActual = PAISES[a.pais] ? a.pais : "PE";
  const modeloGuardado = (a.modelo || "").toLowerCase().startsWith("gemini") ? "" : (a.modelo || "");
  const srv = ctx.estadoIA;

  cont.innerHTML = `
    ${ui.encabezadoHtml("Ajustes", "Personaliza la app, tu ubicación y la IA.")}
    <div class="grid-2">
      <div class="hoja">
        <h5 class="hoja-title">Ubicación y moneda</h5>
        <p class="caption">Se usan para elegir las tiendas del comparador y para buscar precios en tu ciudad.</p>
        <div class="field"><label>País</label>
          <select id="aj-pais" class="input">
            ${Object.entries(PAISES).map(([cod, p]) => `<option value="${cod}" ${cod === paisActual ? "selected" : ""}>${an.escHtml(p.nombre)}${p.tiendas.length ? ` (${p.tiendas.length} tiendas)` : ""}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>Ciudad</label><input id="aj-ciudad" class="input" value="${an.escHtml(a.ciudad)}" placeholder="Ej. Lima, Arequipa, Bogotá…"></div>
        <div class="field"><label>Símbolo de moneda</label><input id="aj-moneda" class="input" maxlength="4" value="${an.escHtml(a.moneda || PAISES[paisActual].moneda)}"></div>
        <div class="field"><label>Tu nombre (opcional)</label><input id="aj-nombre" class="input" value="${an.escHtml(a.nombre)}" placeholder="Para saludarte en el inicio"></div>
        <div class="row">
          <button type="button" class="btn btn-primary flex-1" id="aj-save-ubic"><span class="ms">save</span> Guardar</button>
          <button type="button" class="btn flex-1" id="aj-det-ubic"><span class="ms">my_location</span> Detectar</button>
        </div>
        <div id="aj-tiendas" style="margin-top:10px"></div>
      </div>

      <div class="hoja">
        <h5 class="hoja-title">Inteligencia artificial (Claude)</h5>
        <p class="caption">Claude habilita el chat, los informes, la lista sugerida, la lectura de movimientos y la búsqueda de precios en internet.</p>
        ${srv.activa
          ? ui.alertaHtml("success", `Claude activo en el servidor (pasarela: <code>${an.escHtml(srv.baseUrl)}</code> · límite: ${Math.round(srv.timeoutMs / 1000)} s).`)
          : srv.modoSimulado
            ? ui.alertaHtml("info", "Modo simulado activo en el servidor. Pega una clave abajo si deseas probar Claude.")
            : ui.alertaHtml("warning", "Sin clave en el servidor. Pega tu API Key abajo o configúrala en las variables de Netlify (<code>ANTHROPIC_API_KEY</code>).")}
        <div class="field">
          <label>${srv.activa ? "API Key de Claude (opcional)" : "API Key de Claude"}</label>
          <input id="aj-key" type="password" class="input" value="${an.escHtml(a.api_key || "")}" placeholder="${srv.activa ? "Usando clave configurada en el servidor" : "sk-..."}">
        </div>
        <div class="field">
          <label>Modelo</label>
          <input id="aj-modelo" class="input" value="${an.escHtml(modeloGuardado)}" placeholder="${MODELO_CLAUDE}">
        </div>
        <button type="button" class="btn btn-primary" id="aj-save-ia"><span class="ms">save</span> Guardar IA</button>
        <p class="caption">Con IA, solo se envía un resumen de tus totales y lo que preguntes; nunca tus datos completos.</p>
      </div>
    </div>

    <div class="grid-2">
      <div class="hoja">
        <h5 class="hoja-title">Automatización</h5>
        <label class="chk-row" style="margin-bottom:10px">
          <input type="checkbox" id="aj-auto-fijos" ${a.auto_fijos === "1" ? "checked" : ""}>
          <span>Registrar gastos e ingresos fijos automáticamente</span>
        </label>
        <label class="chk-row" style="margin-bottom:10px">
          <input type="checkbox" id="aj-alertas" ${a.alertas === "1" ? "checked" : ""}>
          <span>Avisarme al abrir si me paso de un presupuesto</span>
        </label>
        <div class="hoja-footer"><button type="button" id="aj-ir-fijos"><span class="ms">event_repeat</span> Configurar gastos fijos</button></div>
      </div>

      <div class="hoja">
        <h5 class="hoja-title">Tus datos y cuenta</h5>
        <p class="caption">${db.enNube() ? `Conectado en la nube como <b>${an.escHtml(db.usuario()?.email || "")}</b> (Supabase).` : "Guardado localmente en este navegador. Puedes sincronizar con una cuenta en la nube cuando quieras."}</p>
        <div class="row" style="margin-bottom:8px">
          <button type="button" class="btn flex-1" id="aj-cuenta"><span class="ms">cloud</span> ${db.enNube() ? "Cerrar sesión" : "Entrar / Crear cuenta"}</button>
          <button type="button" class="btn flex-1" id="aj-backup"><span class="ms">download</span> Copia JSON</button>
        </div>
        <div class="row">
          <button type="button" class="btn flex-1" id="aj-ejemplo"><span class="ms">bolt</span> Datos de ejemplo</button>
          <button type="button" class="btn btn-danger flex-1" id="aj-borrar"><span class="ms">delete_forever</span> Borrar todo</button>
        </div>
      </div>
    </div>
  `;

  const pintarTiendas = (cod) => {
    const ts = PAISES[cod]?.tiendas || [];
    cont.querySelector("#aj-tiendas").innerHTML = ts.length
      ? `<span class="caption">Tiendas del comparador:</span> ${ts.map(([t]) => `<span class="chip">${an.escHtml(t)}</span>`).join("")}`
      : ui.alertaHtml("info", "Para este país no hay tiendas con catálogo directo; el comparador usará la búsqueda con IA.");
  };
  pintarTiendas(paisActual);

  cont.querySelector("#aj-pais").onchange = (e) => {
    const cod = e.target.value;
    cont.querySelector("#aj-moneda").value = PAISES[cod]?.moneda || "$";
    pintarTiendas(cod);
  };

  cont.querySelector("#aj-save-ubic").onclick = async () => {
    await db.guardarAjustes({
      pais: cont.querySelector("#aj-pais").value,
      ciudad: cont.querySelector("#aj-ciudad").value.trim(),
      moneda: cont.querySelector("#aj-moneda").value.trim(),
      nombre: cont.querySelector("#aj-nombre").value.trim(),
    });
    ui.toast("Ajustes guardados.");
    ctx.refrescar();
  };

  cont.querySelector("#aj-det-ubic").onclick = async () => {
    try {
      const d = await fetch("/api/precios?accion=ubicacion").then((r) => r.json());
      if (d.error) throw new Error(d.error);
      if (PAISES[d.pais]) cont.querySelector("#aj-pais").value = d.pais;
      cont.querySelector("#aj-ciudad").value = d.ciudad || "";
      cont.querySelector("#aj-moneda").value = PAISES[cont.querySelector("#aj-pais").value]?.moneda || "$";
      pintarTiendas(cont.querySelector("#aj-pais").value);
      ui.toast("Ubicación detectada. Pulsa Guardar para confirmar.");
    } catch (err) {
      ui.toast(err.message || "No se pudo detectar ubicación", "error");
    }
  };

  cont.querySelector("#aj-save-ia").onclick = async () => {
    await db.guardarAjustes({
      api_key: cont.querySelector("#aj-key").value.trim(),
      modelo: cont.querySelector("#aj-modelo").value.trim(),
    });
    ui.toast("Ajustes de IA guardados.");
    ctx.refrescar();
  };

  const guardarAuto = async () => {
    await db.guardarAjustes({
      auto_fijos: cont.querySelector("#aj-auto-fijos").checked ? "1" : "0",
      alertas: cont.querySelector("#aj-alertas").checked ? "1" : "0",
    });
    ui.toast("Automatización actualizada.");
    ctx.refrescar();
  };
  cont.querySelector("#aj-auto-fijos").onchange = guardarAuto;
  cont.querySelector("#aj-alertas").onchange = guardarAuto;
  cont.querySelector("#aj-ir-fijos").onclick = () => ctx.ir("movimientos", "fijos");

  cont.querySelector("#aj-cuenta").onclick = async () => {
    if (db.enNube()) {
      await db.cerrarSesion();
      ui.toast("Sesión cerrada.");
      ctx.refrescar();
    } else {
      ctx.abrirCuenta();
    }
  };

  cont.querySelector("#aj-backup").onclick = () => {
    const blob = new Blob([db.exportar()], { type: "application/json;charset=utf-8" });
    const aEl = document.createElement("a");
    aEl.href = URL.createObjectURL(blob);
    aEl.download = "finanzas_respaldo.json";
    aEl.click();
    URL.revokeObjectURL(aEl.href);
  };

  cont.querySelector("#aj-ejemplo").onclick = async () => {
    if (ctx.df.length && !confirm("Se reemplazarán tus datos actuales por datos de ejemplo. ¿Continuar?")) return;
    await db.cargarDatosEjemplo(ctx.hoy);
    ui.toast("Datos de ejemplo cargados.");
    ctx.refrescar();
  };

  cont.querySelector("#aj-borrar").onclick = async () => {
    const conf = prompt("Esta acción borra todos tus movimientos, presupuestos, metas y listas.\nEscribe BORRAR para confirmar:");
    if (conf?.trim().toUpperCase() !== "BORRAR") return;
    await db.borrarTodo();
    ui.toast("Datos borrados.");
    ctx.refrescar();
  };
}
