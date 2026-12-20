import { CAT_GASTO, COLOR_AHORRO, COLOR_INGRESO, ICONOS_META, NECESIDADES } from "../config.js";
import * as an from "../analisis.js";
import * as db from "../db.js";
import * as ui from "../ui.js";

let sugeridosTemp = null;

function renderPresupuestos(cont, ctx) {
  const base = sugeridosTemp || ctx.presupuestos;
  const limites = Object.fromEntries(CAT_GASTO.map((c) => [c, Number(base[c] || 0)]));
  const prom = an.promediosMensuales(ctx.df, ctx.hoy.slice(0, 7));

  let avanceHtml = `<p class="caption">Elige un mes en el menú lateral para ver el seguimiento.</p>`;
  if (ctx.esMes) {
    if (!Object.keys(ctx.presupuestos).length) {
      avanceHtml = `<div class="vacio">Define límites arriba para ver aquí tu avance.</div>`;
    } else {
      const est = an.estadoPresupuestos(ctx.d, ctx.presupuestos);
      const gastado = est.reduce((s, r) => s + r.gastado, 0);
      const limite = est.reduce((s, r) => s + r.limite, 0);
      const proy = an.proyeccionMes(ctx.d, ctx.periodo, ctx.hoy);
      const sinLim = an.gastoPorCategoria(ctx.d).filter(([c]) => !ctx.presupuestos[c]);
      avanceHtml = `
        <div class="grid-3" style="margin-bottom:12px">
          <div class="metric"><div class="metric-label">Presupuesto</div><div class="metric-val">${an.escHtml(an.fmt(limite, ctx.moneda, 0))}</div></div>
          <div class="metric"><div class="metric-label">Gastado</div><div class="metric-val">${an.escHtml(an.fmt(gastado, ctx.moneda, 0))}</div><div class="metric-sub">${limite ? `${((gastado / limite) * 100).toFixed(0)}%` : ""}</div></div>
          <div class="metric"><div class="metric-label">Disponible</div><div class="metric-val">${an.escHtml(an.fmt(limite - gastado, ctx.moneda, 0))}</div></div>
        </div>
        ${est.map((f) => {
          let der = f.restante >= 0
            ? `${an.fmt(f.gastado, ctx.moneda, 0)} de ${an.fmt(f.limite, ctx.moneda, 0)}, quedan ${an.fmt(f.restante, ctx.moneda, 0)}`
            : `${an.fmt(f.gastado, ctx.moneda, 0)} de ${an.fmt(f.limite, ctx.moneda, 0)}, te pasaste ${an.fmt(-f.restante, ctx.moneda, 0)}`;
          if (f.restante > 0 && proy) der += ` (${an.fmt(f.restante / proy.restantes, ctx.moneda, 0)}/día)`;
          return ui.barraHtml(f.categoria, f.gastado, f.limite, der);
        }).join("")}
        ${sinLim.length ? `<p class="caption">Sin límite: ${sinLim.map(([c, v]) => `${an.escHtml(c)} ${an.escHtml(an.fmt(v, ctx.moneda, 0))}`).join(", ")}</p>` : ""}
      `;
    }
  }

  cont.innerHTML = `
    <div class="hoja">
      <h5 class="hoja-title">Límites mensuales</h5>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Categoría</th><th>Grupo</th><th>Límite (${an.escHtml(ctx.moneda)})</th></tr></thead>
        <tbody>${CAT_GASTO.map((c) => `
          <tr>
            <td>${an.escHtml(c)}</td>
            <td><span class="chip">${NECESIDADES.has(c) ? "Necesidad" : "Deseo"}</span></td>
            <td><input type="number" min="0" step="10" class="input-cell pres-inp" data-cat="${an.escHtml(c)}" value="${limites[c]}"></td>
          </tr>`).join("")}
        </tbody>
      </table></div>
      <div id="pres-total" style="margin:6px 0"></div>
      <button type="button" class="btn btn-primary btn-block" id="pres-save"><span class="ms">save</span> Guardar presupuestos</button>
      <p class="caption" style="margin-top:10px">¿No sabes por dónde empezar? Te propongo valores:</p>
      <div class="row">
        <button type="button" class="btn flex-1" id="pres-hist" ${!ctx.df.length ? "disabled" : ""}><span class="ms">auto_awesome</span> Según mi historial</button>
        <button type="button" class="btn flex-1" id="pres-503020" ${!ctx.df.length ? "disabled" : ""}><span class="ms">auto_awesome</span> Regla 50/30/20</button>
      </div>
      ${sugeridosTemp ? `<div class="alert info" style="margin-top:10px"><span class="ms">lightbulb</span><div>Valores sugeridos cargados en la tabla. Revísalos y pulsa <b>Guardar presupuestos</b>.</div></div>` : ""}
    </div>

    <div class="hoja">
      <h5 class="hoja-title">Cómo vas en ${an.escHtml(ctx.etiqueta)}</h5>
      ${avanceHtml}
    </div>
  `;

  const actualizarTotal = () => {
    const vals = {};
    let total = 0;
    cont.querySelectorAll(".pres-inp").forEach((inp) => {
      const v = Math.max(0, Number(inp.value || 0));
      vals[inp.dataset.cat] = v;
      total += v;
    });
    let txt = `Total presupuestado: <b>${an.escHtml(an.fmt(total, ctx.moneda))}</b>`;
    if (prom?.ingresos) {
      const pct = (total / prom.ingresos) * 100;
      txt += `, el ${pct.toFixed(0)}% de tu ingreso promedio <span class="chip ${pct <= 80 ? "ok" : "warn"}">${pct <= 80 ? "deja espacio para ahorrar" : "deja poco para ahorrar"}</span>`;
    }
    cont.querySelector("#pres-total").innerHTML = txt;
    return vals;
  };

  cont.querySelectorAll(".pres-inp").forEach((inp) => {
    inp.oninput = actualizarTotal;
  });
  actualizarTotal();

  cont.querySelector("#pres-save").onclick = async () => {
    const vals = actualizarTotal();
    await db.guardarPresupuestos(vals);
    sugeridosTemp = null;
    ui.toast("Presupuestos guardados.");
    ctx.refrescar();
  };
  cont.querySelector("#pres-hist").onclick = () => {
    sugeridosTemp = an.sugerirPresupuestos(ctx.df, ctx.hoy.slice(0, 7), "historial");
    renderPresupuestos(cont, ctx);
  };
  cont.querySelector("#pres-503020").onclick = () => {
    sugeridosTemp = an.sugerirPresupuestos(ctx.df, ctx.hoy.slice(0, 7), "503020");
    renderPresupuestos(cont, ctx);
  };
}

function abrirModalMeta(ctx) {
  let icono = ICONOS_META[0];
  const html = `
    <div class="field">
      <label>Icono</label>
      <div class="pills" id="meta-iconos">
        ${ICONOS_META.map((ic, i) => `<button type="button" class="pill ${i === 0 ? "active" : ""}" data-ic="${ic}"><span class="ms">${ic}</span></button>`).join("")}
      </div>
    </div>
    <div class="field"><label>Nombre</label><input id="meta-nom" class="input" placeholder="Ej. Fondo de emergencia, viaje, laptop…"></div>
    <div class="grid-2">
      <div class="field"><label>Objetivo (${an.escHtml(ctx.moneda)})</label><input id="meta-obj" type="number" min="1" step="100" class="input" value="1000"></div>
      <div class="field"><label>Ya ahorrado (${an.escHtml(ctx.moneda)})</label><input id="meta-aho" type="number" min="0" step="50" class="input" value="0"></div>
    </div>
    <div class="field">
      <label class="row"><input type="checkbox" id="meta-con-fecha"> Tiene fecha límite</label>
      <input id="meta-fecha" type="date" class="input" min="${ctx.hoy}" disabled>
    </div>
    <button type="button" class="btn btn-primary btn-block" id="meta-crear"><span class="ms">add</span> Crear meta</button>
  `;
  ui.abrirModal("Nueva meta de ahorro", html, (body, cerrar) => {
    body.querySelectorAll("#meta-iconos .pill").forEach((b) => {
      b.onclick = () => {
        icono = b.dataset.ic;
        body.querySelectorAll("#meta-iconos .pill").forEach((x) => x.classList.toggle("active", x === b));
      };
    });
    const chk = body.querySelector("#meta-con-fecha");
    const fec = body.querySelector("#meta-fecha");
    chk.onchange = () => { fec.disabled = !chk.checked; };
    body.querySelector("#meta-crear").onclick = async () => {
      const nombre = body.querySelector("#meta-nom").value.trim();
      const obj = Number(body.querySelector("#meta-obj").value);
      const aho = Number(body.querySelector("#meta-aho").value || 0);
      if (!nombre) return ui.toast("Ponle un nombre a tu meta.", "error");
      if (!(obj > 0)) return ui.toast("El objetivo debe ser mayor a 0.", "error");
      await db.crearMeta(nombre, icono, obj, aho, chk.checked ? fec.value || null : null);
      ui.toast(`Meta «${nombre}» creada.`);
      cerrar();
      ctx.refrescar();
    };
  });
}

function renderMetas(cont, ctx) {
  const prom = an.promediosMensuales(ctx.df, "9999-99");
  const ahorroMensual = prom ? Math.max(prom.saldo, 0) : 0;
  const totalMetas = ctx.metas.reduce((s, m) => s + Number(m.ahorrado || 0), 0);
  const avance = an.avanceMetas(ctx.metas, ahorroMensual, ctx.hoy);

  cont.innerHTML = `
    <div class="grid-3" style="margin-bottom:1rem;align-items:center">
      <div class="metric"><div class="metric-label">Ahorro mensual promedio</div><div class="metric-val">${an.escHtml(an.fmt(ahorroMensual, ctx.moneda))}</div></div>
      <div class="metric"><div class="metric-label">Total en metas</div><div class="metric-val">${an.escHtml(an.fmt(totalMetas, ctx.moneda))}</div></div>
      <button type="button" class="btn btn-primary" style="height:54px" id="btn-nueva-meta"><span class="ms">add</span> Nueva meta</button>
    </div>
    ${!avance.length
      ? `<div class="vacio">Aún no tienes metas. Crea la primera: un fondo de emergencia de 3 meses de gastos es un gran inicio.</div>`
      : `<div class="grid-2">${avance.map((m) => {
          let estado = "";
          if (m.falta <= 0) {
            estado = `<span class="chip ok">Completada</span>`;
          } else {
            const partes = [`Faltan <b>${an.escHtml(an.fmt(m.falta, ctx.moneda))}</b>`];
            if (m.necesarioMes !== null) {
              partes.push(`para el ${an.escHtml(m.fecha_limite)}: aparta <b>${an.escHtml(an.fmt(m.necesarioMes, ctx.moneda))}/mes</b>`);
            } else if (m.mesesEstimados) {
              partes.push(`a tu ritmo, en <b>${m.mesesEstimados.toFixed(1)} meses</b>`);
            }
            const chip = m.aTiempo === true ? `<span class="chip ok">a tiempo</span>` : m.aTiempo === false ? `<span class="chip warn">necesitas ahorrar más</span>` : "";
            estado = `${partes.join(", ")}. ${chip}`;
          }
          return `
            <div class="hoja" data-meta="${m.id}">
              <div class="row" style="justify-content:space-between;margin-bottom:8px">
                <h4 style="margin:0"><span class="ms">${an.escHtml(m.icono || "flag")}</span> ${an.escHtml(m.nombre)}</h4>
                <button type="button" class="icon-btn btn-del-meta" title="Eliminar meta"><span class="ms">delete</span></button>
              </div>
              ${ui.barraHtml(`${an.fmt(m.ahorrado, ctx.moneda)} de ${an.fmt(m.objetivo, ctx.moneda)}`, m.ahorrado, m.objetivo, `${(m.pct * 100).toFixed(0)}%`, m.falta <= 0 ? COLOR_INGRESO : COLOR_AHORRO)}
              <div style="font-size:.88rem;margin-bottom:10px">${estado}</div>
              <div class="row">
                <input type="number" min="0" step="50" class="input flex-1 meta-monto" placeholder="Monto">
                <button type="button" class="btn btn-sm btn-ap"><span class="ms">add</span> Aportar</button>
                <button type="button" class="btn btn-sm btn-re"><span class="ms">remove</span> Retirar</button>
              </div>
            </div>`;
        }).join("")}</div>`}
  `;

  cont.querySelector("#btn-nueva-meta").onclick = () => abrirModalMeta(ctx);
  cont.querySelectorAll("[data-meta]").forEach((card) => {
    const id = Number(card.dataset.meta);
    const inp = card.querySelector(".meta-monto");
    card.querySelector(".btn-ap").onclick = async () => {
      const m = Number(inp.value);
      if (!(m > 0)) return;
      await db.moverAhorroMeta(id, m);
      ui.toast(`Aportaste ${an.fmt(m, ctx.moneda)}.`);
      ctx.refrescar();
    };
    card.querySelector(".btn-re").onclick = async () => {
      const m = Number(inp.value);
      if (!(m > 0)) return;
      await db.moverAhorroMeta(id, -m);
      ui.toast(`Retiraste ${an.fmt(m, ctx.moneda)}.`);
      ctx.refrescar();
    };
    card.querySelector(".btn-del-meta").onclick = async () => {
      if (!confirm("¿Eliminar esta meta? No se puede deshacer.")) return;
      await db.eliminarMeta(id);
      ui.toast("Meta eliminada.");
      ctx.refrescar();
    };
  });
}

export function render(cont, ctx, sub = "presupuestos") {
  const sec = sub === "metas" ? "metas" : "presupuestos";
  cont.innerHTML = `
    ${ui.encabezadoHtml("Presupuestos y metas", "Ponte límites para gastar y metas para ahorrar.")}
    <div class="seg-tabs">
      <button type="button" class="seg-btn ${sec === "presupuestos" ? "active" : ""}" data-tab="presupuestos"><span class="ms">account_balance_wallet</span> Presupuestos</button>
      <button type="button" class="seg-btn ${sec === "metas" ? "active" : ""}" data-tab="metas"><span class="ms">flag</span> Metas de ahorro</button>
    </div>
    <div id="plan-sub"></div>
  `;
  cont.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => ctx.ir("plan", b.dataset.tab);
  });
  const subEl = cont.querySelector("#plan-sub");
  if (sec === "metas") renderMetas(subEl, ctx);
  else renderPresupuestos(subEl, ctx);
}
