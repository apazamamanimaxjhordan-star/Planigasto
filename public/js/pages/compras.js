import {
  CANASTA_BASICA, COLOR_AHORRO, COLOR_GASTO, PAISES, SUGERENCIAS_COMPRA,
} from "../config.js";
import * as an from "../analisis.js";
import * as db from "../db.js";
import * as jl from "../juliaca.js";
import * as ui from "../ui.js";

let comprasRes = null;
let comprasWeb = null;
let historialCache = {};
let cercanosState = { pos: null, lugar: null, lugares: null, fuente: "", radio: 2000, precios: null };
let juliacaState = { sisap: null, elegidos: jl.PUNTOS.filter((p) => p.elegido).map((p) => p.nombre), inicio: "Plaza de Armas", res: null };

function presupuestoAlimentacion(ctx) {
  const limite = ctx.presupuestos?.["Alimentación"];
  if (!limite) return null;
  const mes = ctx.hoy.slice(0, 7);
  const dMes = ctx.df.filter((m) => m.fecha.startsWith(mes));
  const gastado = Number(Object.fromEntries(an.gastoPorCategoria(dMes))["Alimentación"] || 0);
  return { restante: Math.max(limite - gastado, 0), limite, gastado };
}

async function compararProductos(pais, lista) {
  const ahora = Date.now();
  const faltan = lista.map(([p]) => p).filter((p) => {
    const c = historialCache[`${pais}|${p.toLowerCase()}`];
    return !c || ahora - c.t > 3600_000;
  });
  if (faltan.length) {
    const r = await fetch("/api/precios", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pais, consultas: faltan }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "No se pudo consultar precios.");
    const mejores = [];
    for (const [consulta, res] of Object.entries(data.resultados || {})) {
      historialCache[`${pais}|${consulta.toLowerCase()}`] = { t: ahora, res };
      const porTienda = new Map();
      for (const item of res) {
        if (!porTienda.has(item.tienda) || item.precio < porTienda.get(item.tienda).precio) {
          porTienda.set(item.tienda, item);
        }
      }
      mejores.push(...porTienda.values());
    }
    if (mejores.length) await db.guardarPrecios(pais, mejores);
  }
  const resultados = {};
  for (const [p] of lista) {
    resultados[p] = historialCache[`${pais}|${p.toLowerCase()}`]?.res || [];
  }
  return resultados;
}

function renderComparar(cont, ctx) {
  const pais = ctx.ajustes.pais && PAISES[ctx.ajustes.pais] ? ctx.ajustes.pais : "PE";
  const info = PAISES[pais] || PAISES.OT;
  const ciudad = ctx.ajustes.ciudad || "";
  const tiendas = info.tiendas || [];
  const sug = presupuestoAlimentacion(ctx);
  let presupuesto = sug ? (sug.restante > 0 ? Math.round(sug.restante * 100) / 100 : Math.round(sug.limite * 25) / 100) : 200;
  let lista = db.estado().lista.map(([p, c]) => [p, Number(c)]);
  let elegidosIdx = {};

  const pintar = () => {
    const faltantesQuick = SUGERENCIAS_COMPRA.filter((s) => !lista.some(([p]) => p.toLowerCase() === s.toLowerCase()));
    const lugar = ciudad ? `${ciudad}, ${info.nombre}` : info.nombre;
    const subInfo = tiendas.length
      ? `Comparamos tu lista en ${tiendas.map(([t]) => t).join(", ")}, las tiendas online de <b>${an.escHtml(lugar)}</b>.`
      : `Para <b>${an.escHtml(lugar)}</b> no hay tiendas con catálogo directo: usa la búsqueda con IA.`;

    cont.innerHTML = `
      <p class="caption" style="text-align:center;margin-bottom:12px">${subInfo}</p>
      <div class="grid-2">
        <div class="hoja">
          <h5 class="hoja-title">Mi lista de compras</h5>
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Producto</th><th style="width:90px">Cant.</th><th style="width:42px"></th></tr></thead>
            <tbody id="comp-lista-body"></tbody>
          </table></div>
          <div class="row" style="margin-bottom:8px">
            <input id="comp-new-prod" class="input flex-1" placeholder="Agregar producto (ej. Arroz 1kg)">
            <button type="button" class="btn btn-sm" id="comp-add"><span class="ms">add</span> Agregar</button>
          </div>
          ${faltantesQuick.length ? `<div class="caption">Agregar rápido:</div><div class="pills">${faltantesQuick.map((s) => `<button type="button" class="pill comp-pill" data-p="${an.escHtml(s)}">+ ${an.escHtml(s)}</button>`).join("")}</div>` : ""}
          <details style="margin-top:8px">
            <summary style="cursor:pointer;font-weight:600;font-size:.9rem">Armar una canasta automáticamente</summary>
            <div class="grid-2" style="margin-top:8px">
              <div class="field"><label>Personas</label><input id="comp-pers" type="number" min="1" max="12" value="2" class="input"></div>
              <div class="field"><label>Preferencias (para la IA)</label><input id="comp-pref" class="input" placeholder="Ej. vegetariano, sin lactosa…"></div>
            </div>
            <div class="row">
              <button type="button" class="btn btn-sm flex-1" id="comp-canasta"><span class="ms">shopping_basket</span> Canasta básica semanal</button>
              <button type="button" class="btn btn-sm flex-1" id="comp-ia-lista" ${ctx.iaActiva ? "" : `disabled title="Configura Claude en Ajustes o en el servidor"`}><span class="ms">psychology</span> Sugerir con IA</button>
            </div>
          </details>
          ${lista.length ? `<button type="button" class="btn btn-ghost btn-sm" id="comp-vaciar" style="margin-top:8px"><span class="ms">delete_sweep</span> Vaciar lista</button>` : ""}
        </div>

        <div class="hoja">
          <h5 class="hoja-title">Presupuesto de esta compra</h5>
          <div class="field">
            <label>Monto (${an.escHtml(ctx.moneda)})</label>
            <input id="comp-pres" type="number" min="0" step="10" class="input" value="${presupuesto}">
          </div>
          ${sug
            ? `${ui.barraHtml("Alimentación este mes", sug.gastado, sug.limite, `${an.fmt(sug.gastado, ctx.moneda, 0)} de ${an.fmt(sug.limite, ctx.moneda, 0)}`)}
               ${sug.restante > 0
                 ? `<p class="caption">Por defecto usamos lo que te queda del presupuesto de Alimentación.</p>`
                 : ui.alertaHtml("warning", "Ya usaste todo tu presupuesto de Alimentación este mes; esta compra lo excederá.")}`
            : `<p class="caption">Tip: define un presupuesto de Alimentación y aquí se llenará solo.</p>`}
          ${!ciudad || !tiendas.length ? `<button type="button" class="btn btn-ghost btn-sm" id="comp-ir-aj"><span class="ms">location_on</span> Cambiar país o ciudad</button>` : ""}
        </div>
      </div>

      <div class="row" style="margin:6px 0 14px">
        <button type="button" class="btn btn-primary flex-1" id="comp-buscar" ${lista.length && tiendas.length ? "" : "disabled"}>
          <span class="ms">search</span> Comparar precios en ${tiendas.length} tienda(s)
        </button>
        <button type="button" class="btn flex-1" id="comp-web" ${lista.length && ctx.iaActiva ? "" : "disabled"}>
          <span class="ms">travel_explore</span> Buscar en internet con IA
        </button>
      </div>

      <div id="comp-resultados"></div>
      <div id="comp-web-res"></div>
    `;

    const tbody = cont.querySelector("#comp-lista-body");
    tbody.innerHTML = lista.length
      ? lista.map(([p, c], i) => `
        <tr>
          <td><input class="input-cell comp-p" data-i="${i}" value="${an.escHtml(p)}"></td>
          <td><input type="number" min="1" max="99" class="input-cell comp-c" data-i="${i}" value="${c}"></td>
          <td><button type="button" class="icon-btn comp-del" data-i="${i}"><span class="ms">delete</span></button></td>
        </tr>`).join("")
      : `<tr><td colspan="3" class="caption" style="text-align:center;padding:12px">Tu lista está vacía.</td></tr>`;

    const guardarCambioLista = async () => {
      await db.guardarLista(lista);
      pintar();
    };
    cont.querySelectorAll(".comp-p").forEach((el) => {
      el.onchange = () => { lista[Number(el.dataset.i)][0] = el.value.trim(); guardarCambioLista(); };
    });
    cont.querySelectorAll(".comp-c").forEach((el) => {
      el.onchange = () => { lista[Number(el.dataset.i)][1] = Math.max(1, Number.parseInt(el.value, 10) || 1); guardarCambioLista(); };
    });
    cont.querySelectorAll(".comp-del").forEach((b) => {
      b.onclick = () => { lista.splice(Number(b.dataset.i), 1); guardarCambioLista(); };
    });

    const addNuevo = () => {
      const inp = cont.querySelector("#comp-new-prod");
      const val = inp.value.trim();
      if (!val) return;
      lista.push([val, 1]);
      guardarCambioLista();
    };
    cont.querySelector("#comp-add").onclick = addNuevo;
    cont.querySelector("#comp-new-prod").onkeydown = (e) => { if (e.key === "Enter") addNuevo(); };
    cont.querySelectorAll(".comp-pill").forEach((b) => {
      b.onclick = () => { lista.push([b.dataset.p, 1]); guardarCambioLista(); };
    });

    cont.querySelector("#comp-canasta").onclick = () => {
      const pers = Math.max(1, Number(cont.querySelector("#comp-pers").value || 2));
      lista = CANASTA_BASICA.map(([p, base]) => [p, Math.max(1, Math.ceil(base * pers))]);
      guardarCambioLista();
    };

    cont.querySelector("#comp-ia-lista").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="ms">hourglass_top</span> Pensando…`;
      try {
        const pers = Number(cont.querySelector("#comp-pers").value || 2);
        const pref = cont.querySelector("#comp-pref").value.trim();
        const r = await ctx.llamarIA("sugerir_lista", {
          personas: pers,
          presupuestoTxt: an.fmt(presupuesto, ctx.moneda),
          preferencias: pref,
          pais: info.nombre,
        });
        lista = r.lista || [];
        await db.guardarLista(lista);
        ui.toast("Lista sugerida por Claude.");
        pintar();
      } catch (err) {
        ui.toast(err.message, "error");
        btn.disabled = false;
        btn.innerHTML = `<span class="ms">psychology</span> Sugerir con IA`;
      }
    };

    const btnVaciar = cont.querySelector("#comp-vaciar");
    if (btnVaciar) {
      btnVaciar.onclick = async () => {
        lista = [];
        comprasRes = null;
        await db.guardarLista([]);
        pintar();
      };
    }

    cont.querySelector("#comp-pres").onchange = (e) => { presupuesto = Math.max(0, Number(e.target.value || 0)); };
    const btnAj = cont.querySelector("#comp-ir-aj");
    if (btnAj) btnAj.onclick = () => ctx.ir("ajustes");

    cont.querySelector("#comp-buscar").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="ms">hourglass_top</span> Consultando tiendas…`;
      try {
        const rec = lista.slice(0, 15);
        const resultados = await compararProductos(pais, rec);
        comprasRes = { pais, lista: rec, resultados, hora: new Date().toTimeString().slice(0, 5) };
        pintarResultados();
      } catch (err) {
        ui.toast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.innerHTML = `<span class="ms">search</span> Comparar precios en ${tiendas.length} tienda(s)`;
      }
    };

    cont.querySelector("#comp-web").onclick = async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.innerHTML = `<span class="ms">hourglass_top</span> Buscando en internet…`;
      try {
        const r = await ctx.llamarIA("buscar_precios_web", {
          productos: lista.slice(0, 15),
          ciudad,
          pais: info.nombre,
          presupuestoTxt: an.fmt(presupuesto, ctx.moneda),
        });
        comprasWeb = r;
        pintarWeb();
      } catch (err) {
        ui.toast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.innerHTML = `<span class="ms">travel_explore</span> Buscar en internet con IA`;
      }
    };

    const pintarResultados = () => {
      const resEl = cont.querySelector("#comp-resultados");
      if (!comprasRes || comprasRes.pais !== pais) {
        resEl.innerHTML = "";
        return;
      }
      const { lista: lRes, resultados, hora } = comprasRes;
      const elegidos = [];
      const sinResultado = [];
      const bloques = lRes.map(([prod, cant]) => {
        const opts = resultados[prod] || [];
        if (!opts.length) {
          sinResultado.push(prod);
          return "";
        }
        const idx = Math.min(elegidosIdx[prod] || 0, opts.length - 1);
        const sel = opts[idx];
        elegidos.push({ ...sel, consulta: prod, cantidad: cant, subtotal: sel.precio * cant });

        const porTienda = [];
        const vistosT = new Set();
        for (const o of opts) {
          if (!vistosT.has(o.tienda)) {
            vistosT.add(o.tienda);
            porTienda.push(o);
          }
        }
        const cards = porTienda.slice(0, 4).map((o, i) => `
          <div class="prod ${i === 0 ? "mejor" : ""}">
            ${i === 0 ? `<span class="prod-marca">Más barato</span>` : ""}
            <div class="prod-foto">${o.imagen ? `<img src="${an.escHtml(o.imagen)}" alt="" loading="lazy">` : `<span class="caption">Sin foto</span>`}</div>
            <div class="prod-tienda">${an.escHtml(o.tienda)}</div>
            <div class="prod-nombre" title="${an.escHtml(o.producto)}">${an.escHtml(o.producto)}</div>
            <div class="prod-precio">${o.precio_antes > o.precio ? `<s>antes ${an.escHtml(an.fmt(o.precio_antes, ctx.moneda))}</s>` : ""}${an.escHtml(an.fmt(o.precio, ctx.moneda))}</div>
            <a class="prod-enlace" href="${an.escHtml(o.url)}" target="_blank" rel="noopener">Ver en la tienda</a>
          </div>
        `).join("");

        return `
          <div class="hoja">
            <h5 style="margin:0 0 6px">${an.escHtml(prod)} <span class="caption">×${cant}, en ${vistosT.size} tienda(s)</span></h5>
            <div class="prods">${cards}</div>
            <details style="margin-top:6px">
              <summary style="cursor:pointer;font-size:.86rem;color:var(--petroleo);font-weight:600">Ver las ${opts.length} opciones y elegir otra</summary>
              <select class="input comp-opt-sel" data-prod="${an.escHtml(prod)}" style="margin-top:6px">
                ${opts.map((o, i) => `<option value="${i}" ${i === idx ? "selected" : ""}>${an.escHtml(an.fmt(o.precio, ctx.moneda))} — ${an.escHtml(o.producto)} (${an.escHtml(o.tienda)})</option>`).join("")}
              </select>
            </details>
          </div>
        `;
      }).join("");

      const total = elegidos.reduce((s, e) => s + e.subtotal, 0);
      const porTiendaTot = tiendas.map(([t]) => {
        let sum = 0;
        let enc = 0;
        for (const [p, c] of lRes) {
          const best = (resultados[p] || []).find((o) => o.tienda === t);
          if (best) {
            sum += best.precio * c;
            enc++;
          }
        }
        return { tienda: t, total: sum, encontrados: enc, faltan: lRes.length - enc };
      });
      const completas = porTiendaTot.filter((t) => t.faltan === 0).sort((a, b) => a.total - b.total);
      const dif = presupuesto - total;

      let recHtml = `<p class="caption">Sin productos encontrados.</p>`;
      if (elegidos.length) {
        const items = [];
        if (presupuesto <= 0) items.push(ui.alertaHtml("info", "Pon un presupuesto para saber si te alcanza."));
        else if (dif >= 0) items.push(ui.alertaHtml("success", `Tu compra entra en el presupuesto y te quedan <b>${an.escHtml(an.fmt(dif, ctx.moneda))}</b>.`));
        else {
          items.push(ui.alertaHtml("error", `Te pasas por <b>${an.escHtml(an.fmt(-dif, ctx.moneda))}</b>.`));
          const quitar = [];
          let acum = 0;
          for (const e of [...elegidos].sort((a, b) => b.subtotal - a.subtotal)) {
            if (total - acum <= presupuesto) break;
            quitar.push(e.consulta);
            acum += e.subtotal;
          }
          if (quitar.length) items.push(`<p>• Deja para otra compra: <b>${an.escHtml(quitar.join(", "))}</b> (−${an.escHtml(an.fmt(acum, ctx.moneda))}).</p>`);
        }
        if (completas.length && completas[0].total - total > 0) {
          items.push(`<p>• Mezclar tiendas te ahorra <b>${an.escHtml(an.fmt(completas[0].total - total, ctx.moneda))}</b> frente a comprar todo en ${an.escHtml(completas[0].tienda)}.</p>`);
        }
        recHtml = items.join("");
      }

      resEl.innerHTML = `
        <p class="caption">Consultado a las ${hora}. Precios publicados en la web de cada tienda.</p>
        ${bloques}
        ${sinResultado.length ? ui.alertaHtml("warning", `Sin resultados en las tiendas para: ${an.escHtml(sinResultado.join(", "))}.`) : ""}
        <div class="grid-3" style="margin:10px 0">
          <div class="metric"><div class="metric-label">Tu canasta (${elegidos.length} de ${lRes.length})</div><div class="metric-val">${an.escHtml(an.fmt(total, ctx.moneda))}</div></div>
          <div class="metric"><div class="metric-label">${completas.length ? `Todo en ${an.escHtml(completas[0].tienda)}` : "Todo en una tienda"}</div><div class="metric-val">${completas.length ? an.escHtml(an.fmt(completas[0].total, ctx.moneda)) : "—"}</div></div>
          <div class="metric"><div class="metric-label">${dif >= 0 ? "Te sobra del presupuesto" : "Te pasas del presupuesto"}</div><div class="metric-val">${an.escHtml(an.fmt(Math.abs(dif), ctx.moneda))}</div></div>
        </div>
        <div class="grid-2">
          <div class="hoja">
            <h5 class="hoja-title">Total por tienda</h5>
            <div class="chart-box"><canvas id="ch-tiendas"></canvas></div>
          </div>
          <div class="hoja">
            <h5 class="hoja-title">Recomendación</h5>
            ${recHtml}
          </div>
        </div>
        <div class="row">
          <button type="button" class="btn btn-primary" id="comp-reg" ${elegidos.length ? "" : "disabled"}><span class="ms">receipt_long</span> Registrar compra (${an.escHtml(an.fmt(total, ctx.moneda))})</button>
        </div>
      `;

      resEl.querySelectorAll(".comp-opt-sel").forEach((sel) => {
        sel.onchange = () => {
          elegidosIdx[sel.dataset.prod] = Number(sel.value);
          pintarResultados();
        };
      });

      const activos = porTiendaTot.filter((t) => t.encontrados > 0).sort((a, b) => a.total - b.total);
      if (activos.length) {
        ui.dibujarGrafico(resEl.querySelector("#ch-tiendas"), {
          type: "bar",
          data: {
            labels: activos.map((t) => t.tienda + (t.faltan ? ` (faltan ${t.faltan})` : "")),
            datasets: [{
              label: `Total (${ctx.moneda})`,
              data: activos.map((t) => t.total),
              backgroundColor: activos.map((t) => (t.faltan === 0 ? COLOR_AHORRO : "#6b6f78")),
              borderRadius: 4,
            }],
          },
          options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
        });
      }

      const btnReg = resEl.querySelector("#comp-reg");
      if (btnReg) {
        btnReg.onclick = async () => {
          await db.agregarMovimientos([{
            fecha: ctx.hoy,
            tipo: "Gasto",
            categoria: "Alimentación",
            monto: Math.round(total * 100) / 100,
            descripcion: `Compra supermercado (${elegidos.length} productos)`,
          }]);
          ui.toast(`Compra de ${an.fmt(total, ctx.moneda)} registrada en Alimentación.`);
          ctx.refrescar();
        };
      }
    };

    const pintarWeb = () => {
      const webEl = cont.querySelector("#comp-web-res");
      if (!comprasWeb) {
        webEl.innerHTML = "";
        return;
      }
      const fHtml = (comprasWeb.fuentes || []).slice(0, 8).map(([t, u]) => `<a href="${an.escHtml(u)}" target="_blank" rel="noopener">${an.escHtml(t)}</a>`).join(", ");
      webEl.innerHTML = `
        <div class="hoja" style="margin-top:1rem">
          <h5 class="hoja-title">Lo que encontró Claude en internet</h5>
          <div class="md-body">${an.renderMarkdown(comprasWeb.texto)}</div>
          ${fHtml ? `<p class="caption">Fuentes: ${fHtml}</p>` : ""}
          <p class="caption">Verifica los precios en la fuente: la IA puede equivocarse.</p>
        </div>
      `;
    };

    pintarResultados();
    pintarWeb();
  };

  pintar();
}

async function renderHistorialPrecios(cont, ctx) {
  const pais = ctx.ajustes.pais && PAISES[ctx.ajustes.pais] ? ctx.ajustes.pais : "PE";
  const consultas = await db.consultasConHistorial(pais);
  if (!consultas.length) {
    cont.innerHTML = `<div class="vacio">Cada vez que comparas precios se guarda un registro. Aquí verás cómo cambian con el tiempo.</div>`;
    return;
  }
  cont.innerHTML = `
    <div class="hoja">
      <div class="field"><label>Producto</label><select id="hist-prod" class="input">${consultas.map((c) => `<option>${an.escHtml(c)}</option>`).join("")}</select></div>
      <div class="chart-box"><canvas id="ch-hist-p"></canvas></div>
      <div class="table-wrap" style="margin-top:12px"><table class="data-table"><thead><tr><th>Tienda</th><th>Producto</th><th>Último precio</th><th>Consultado</th></tr></thead><tbody id="hist-tbody"></tbody></table></div>
    </div>
  `;
  const sel = cont.querySelector("#hist-prod");
  const pintarHist = async () => {
    const filas = await db.historialPrecios(pais, sel.value);
    const ult = new Map();
    for (const f of filas) ult.set(f.tienda, f);
    cont.querySelector("#hist-tbody").innerHTML = [...ult.values()]
      .sort((a, b) => a.precio - b.precio)
      .map((f) => `<tr><td>${an.escHtml(f.tienda)}</td><td>${an.escHtml(f.nombre)}</td><td><b>${an.escHtml(an.fmt(f.precio, ctx.moneda))}</b></td><td>${String(f.fecha).slice(0, 16).replace("T", " ")}</td></tr>`)
      .join("");
    const porTienda = {};
    for (const f of filas) {
      if (!porTienda[f.tienda]) porTienda[f.tienda] = [];
      porTienda[f.tienda].push({ x: String(f.fecha).slice(0, 10), y: f.precio });
    }
    const paleta = ["#0E6C74", "#00A884", "#182448", "#D7A25A", "#D64550"];
    ui.dibujarGrafico(cont.querySelector("#ch-hist-p"), {
      type: "line",
      data: {
        labels: [...new Set(filas.map((f) => String(f.fecha).slice(0, 10)))],
        datasets: Object.entries(porTienda).map(([t, pts], i) => ({
          label: t,
          data: pts.map((p) => p.y),
          borderColor: paleta[i % paleta.length],
          tension: 0.2,
        })),
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
  };
  sel.onchange = pintarHist;
  pintarHist();
}

function renderCerca(cont, ctx) {
  const paisDef = ctx.ajustes.pais && PAISES[ctx.ajustes.pais] ? ctx.ajustes.pais : "PE";
  cont.innerHTML = `
    <div class="hoja">
      <div class="grid-3" style="align-items:end">
        <div>
          <label class="caption">Desde este dispositivo</label>
          <button type="button" class="btn btn-primary btn-block" id="cerca-geo"><span class="ms">my_location</span> Usar mi ubicación</button>
        </div>
        <div class="field" style="margin:0">
          <label>O escribe tu dirección o barrio</label>
          <div class="row">
            <input id="cerca-dir" class="input flex-1" placeholder="Ej. Jr. San Román 250, Juliaca">
            <button type="button" class="btn" id="cerca-dir-btn"><span class="ms">search</span></button>
          </div>
        </div>
        <div class="field" style="margin:0">
          <label>Buscar a</label>
          <select id="cerca-rad" class="input">
            <option value="1000" ${cercanosState.radio === 1000 ? "selected" : ""}>1 km</option>
            <option value="2000" ${cercanosState.radio === 2000 ? "selected" : ""}>2 km</option>
            <option value="5000" ${cercanosState.radio === 5000 ? "selected" : ""}>5 km</option>
          </select>
        </div>
      </div>
    </div>
    <div id="cerca-contenido"></div>
  `;

  const subCont = cont.querySelector("#cerca-contenido");

  const cargarTiendas = async () => {
    if (!cercanosState.pos) {
      subCont.innerHTML = `<div class="vacio">Pulsa «Usar mi ubicación» o escribe tu dirección. Tu ubicación solo se usa para buscar tiendas cercanas.</div>`;
      return;
    }
    const { lat, lon, origen } = cercanosState.pos;
    subCont.innerHTML = `<div class="hoja"><p class="caption">Buscando tiendas cerca de ti…</p></div>`;
    try {
      const [lugRes, tienRes] = await Promise.all([
        fetch(`/api/cercanos?accion=lugar&lat=${lat}&lon=${lon}`).then((r) => r.json()).catch(() => ({})),
        fetch(`/api/cercanos?accion=tiendas&lat=${lat}&lon=${lon}&radio=${cercanosState.radio}`).then((r) => r.json()),
      ]);
      cercanosState.lugar = lugRes;
      cercanosState.lugares = tienRes.lugares || [];
      cercanosState.fuente = tienRes.fuente || "OpenStreetMap";

      const pais = PAISES[lugRes.pais] ? lugRes.pais : paisDef;
      const tiendasPais = PAISES[pais]?.tiendas || [];
      const cadenas = {};
      for (const p of cercanosState.lugares) {
        const cad = jl.cadenaDe(p.nombre, tiendasPais);
        if (cad) cadenas[p.nombre] = cad;
      }

      const donde = [lugRes.ciudad, lugRes.region].filter(Boolean).join(", ") || "tu zona";
      subCont.innerHTML = `
        <p class="enc-sub" style="margin-bottom:12px">Estás en <b>${an.escHtml(donde)}</b>, según ${an.escHtml(origen)}.</p>
        ${tienRes.aviso ? ui.alertaHtml("warning", an.escHtml(tienRes.aviso)) : ""}
        <div class="grid-2">
          <div class="hoja">
            <div id="cerca-map" class="map-box"></div>
            <p class="caption">Lugares de ${an.escHtml(cercanosState.fuente)}. Dorado: tú. Añil: cadenas con precios online. Fucsia: mercados.</p>
          </div>
          <div class="hoja" style="max-height:440px;overflow-y:auto">
            <h5 class="hoja-title">${cercanosState.lugares.length} lugares cerca</h5>
            ${cercanosState.lugares.length ? cercanosState.lugares.slice(0, 25).map((p) => {
              const dist = p.km < 1 ? `${Math.round(p.km * 1000)} m` : `${p.km.toFixed(1)} km`;
              const chips = `${p.abierto === true ? `<span class="chip ok">Abierto</span>` : p.abierto === false ? `<span class="chip mal">Cerrado</span>` : ""}${cadenas[p.nombre] ? `<span class="chip">Precios de ${an.escHtml(cadenas[p.nombre][0])}</span>` : ""}`;
              return `<div style="padding:7px 0;border-bottom:1px solid #EDF1F4"><b>${an.escHtml(p.nombre)}</b><br><span class="caption">${an.escHtml(p.tipo)}, a ${dist}</span> ${chips}</div>`;
            }).join("") : `<p class="caption">No encontré tiendas en ese radio. Prueba con 5 km.</p>`}
          </div>
        </div>
        <div class="hoja">
          <h5 class="hoja-title">Tu lista en las tiendas cercanas</h5>
          <div id="cerca-lista-comp"></div>
        </div>
      `;

      if (globalThis.L) {
        const map = globalThis.L.map("cerca-map").setView([lat, lon], 14);
        globalThis.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(map);
        globalThis.L.circleMarker([lat, lon], { radius: 9, fillColor: "#D7A25A", color: "#fff", weight: 2, fillOpacity: 1 }).bindPopup("Estás aquí").addTo(map);
        for (const p of cercanosState.lugares) {
          const color = cadenas[p.nombre] ? "#182448" : p.tipo === "Mercado" ? "#D64550" : "#5E6B7D";
          globalThis.L.circleMarker([p.lat, p.lon], { radius: 7, fillColor: color, color: "#fff", weight: 1, fillOpacity: 0.9 })
            .bindPopup(`<b>${an.escHtml(p.nombre)}</b><br>${an.escHtml(p.tipo)} (${p.km.toFixed(1)} km)`).addTo(map);
        }
      }

      const lista = db.estado().lista;
      const compEl = subCont.querySelector("#cerca-lista-comp");
      if (!lista.length) {
        compEl.innerHTML = `<p class="caption">Tu lista de compras está vacía. Agrégala en «Comparar precios».</p>`;
      } else if (!tiendasPais.length) {
        compEl.innerHTML = `<p class="caption">Aún no hay tiendas online con stock para tu país.</p>`;
      } else {
        compEl.innerHTML = `<p class="caption">Consultando stock y precios…</p>`;
        const cadUnicas = [...new Map(Object.values(cadenas).map((c) => [c[0], c])).values()];
        const tiendasConsultar = cadUnicas.length ? cadUnicas : tiendasPais;
        const resp = await fetch("/api/precios", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pais, consultas: lista.map(([p]) => p), tiendas: tiendasConsultar, conAgotados: true }),
        }).then((r) => r.json());
        const filas = lista.map(([prod, cant]) => {
          const opts = (resp.resultados?.[prod] || []).filter((o) => o.stock > 0);
          const mejor = opts[0];
          return `<tr><td>${an.escHtml(prod)}${cant > 1 ? ` ×${cant}` : ""}</td><td>${mejor ? an.escHtml(mejor.tienda) : "Sin stock"}</td><td>${mejor ? an.escHtml(an.fmt(mejor.precio, ctx.moneda)) : "—"}</td><td>${mejor ? `<a href="${an.escHtml(mejor.url)}" target="_blank" rel="noopener">Ver</a>` : ""}</td></tr>`;
        }).join("");
        compEl.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Producto</th><th>Dónde conviene</th><th>Precio</th><th>Enlace</th></tr></thead><tbody>${filas}</tbody></table></div>`;
      }
    } catch (err) {
      subCont.innerHTML = ui.alertaHtml("error", an.escHtml(err.message));
    }
  };

  cont.querySelector("#cerca-geo").onclick = () => {
    if (!navigator.geolocation) return ui.toast("Tu navegador no permite geolocalización.", "error");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        cercanosState.pos = { lat: p.coords.latitude, lon: p.coords.longitude, origen: "tu navegador" };
        cargarTiendas();
      },
      () => ui.toast("No se pudo obtener tu ubicación. Escribe tu dirección.", "warning"),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };
  const buscarDir = async () => {
    const q = cont.querySelector("#cerca-dir").value.trim();
    if (!q) return;
    const d = await fetch(`/api/cercanos?accion=buscar&q=${encodeURIComponent(q)}`).then((r) => r.json());
    if (!d.posicion) return ui.toast(`No encontré «${q}».`, "search_off");
    cercanosState.pos = { lat: d.posicion.lat, lon: d.posicion.lon, origen: "la dirección que escribiste" };
    cargarTiendas();
  };
  cont.querySelector("#cerca-dir-btn").onclick = buscarDir;
  cont.querySelector("#cerca-dir").onkeydown = (e) => { if (e.key === "Enter") buscarDir(); };
  cont.querySelector("#cerca-rad").onchange = (e) => {
    cercanosState.radio = Number(e.target.value);
    if (cercanosState.pos) cargarTiendas();
  };

  cargarTiendas();
}

async function renderJuliaca(cont, ctx) {
  if (!juliacaState.sisap) {
    cont.innerHTML = `<div class="hoja"><p class="caption">Consultando boletín SISAP Puno y mapa de Juliaca…</p></div>`;
    try {
      juliacaState.sisap = await fetch("/api/juliaca").then((r) => r.json());
    } catch (e) {
      juliacaState.sisap = { error: e.message };
    }
  }

  const datos = juliacaState.sisap;
  const hayError = Boolean(datos?.error);
  const inicioCoords = juliacaState.inicio === "Plaza de Armas"
    ? jl.CENTRO
    : (() => {
        const p = jl.PUNTOS.find((x) => x.nombre === juliacaState.inicio);
        return p ? [p.lat, p.lon] : jl.CENTRO;
      })();
  const puntosSel = jl.PUNTOS.filter((p) => juliacaState.elegidos.includes(p.nombre));
  const [ruta, km] = jl.rutaCorta(inicioCoords, puntosSel);
  const lista = db.estado().lista.slice(0, 15);
  const sug = presupuestoAlimentacion(ctx);
  let presupuesto = sug?.restante > 0 ? Math.round(sug.restante * 100) / 100 : 150;

  cont.innerHTML = `
    <p class="caption" style="text-align:center;margin-bottom:10px">
      ${!hayError && datos.fecha ? `Precios al <b>${an.escHtml(datos.fecha)}</b> (boletín SISAP Puno)` : "Precios SISAP Puno"} y comparación con Plaza Vea online.
    </p>
    ${hayError ? ui.alertaHtml("warning", `No se pudo leer el boletín SISAP ahora mismo; se compara solo con Plaza Vea. (${an.escHtml(datos.error)})`) : ""}
    <div class="grid-2">
      <div class="hoja">
        <div id="jl-map" class="map-box"></div>
        <p class="caption">Fucsia: mercados elegidos. Añil: Plaza Vea. Dorado: punto de partida.</p>
      </div>
      <div class="hoja">
        <h5 class="hoja-title">Puntos de compra</h5>
        <div class="field"><label>Sales desde</label>
          <select id="jl-inicio" class="input">
            <option ${juliacaState.inicio === "Plaza de Armas" ? "selected" : ""}>Plaza de Armas</option>
            ${jl.PUNTOS.map((p) => `<option ${juliacaState.inicio === p.nombre ? "selected" : ""}>${an.escHtml(p.nombre)}</option>`).join("")}
          </select>
        </div>
        <div style="max-height:170px;overflow-y:auto;margin-bottom:10px">
          ${jl.PUNTOS.map((p) => `<label class="row" style="font-size:.85rem;padding:2px 0;cursor:pointer"><input type="checkbox" class="jl-chk" value="${an.escHtml(p.nombre)}" ${juliacaState.elegidos.includes(p.nombre) ? "checked" : ""}> ${an.escHtml(p.nombre)}</label>`).join("")}
        </div>
        ${ruta.length ? `<div style="font-size:.86rem"><b>Ruta sugerida (${km.toFixed(1)} km en línea recta):</b><ol style="margin:4px 0;padding-left:18px">${ruta.map((p) => `<li>${an.escHtml(p.nombre)} <span class="caption">(${p.tipo.toLowerCase()})</span></li>`).join("")}</ol></div>` : `<p class="caption">Elige al menos un punto.</p>`}
      </div>
    </div>

    <div class="hoja">
      <h5 class="hoja-title">Comparar mi lista en Juliaca</h5>
      <div class="grid-2" style="align-items:end">
        <div class="field"><label>Presupuesto (${an.escHtml(ctx.moneda)})</label><input id="jl-pres" type="number" class="input" value="${presupuesto}"></div>
        <div class="field"><label>Tu lista</label><div class="caption">${lista.length ? lista.map(([p, c]) => `${an.escHtml(p)} ×${c}`).join(", ") : "Vacía (agrégala en Comparar precios)"}</div></div>
      </div>
      <button type="button" class="btn btn-primary" id="jl-comp" ${lista.length ? "" : "disabled"}><span class="ms">search</span> Comparar en Juliaca</button>
      <div id="jl-comp-res" style="margin-top:12px"></div>
    </div>

    ${!hayError && datos.filas?.length ? `
      <div class="hoja">
        <h5 class="hoja-title">Precios del día — SISAP Puno</h5>
        <input id="jl-buscar" class="input" placeholder="Buscar producto (ej. papa, pollo, manzana…)" style="margin-bottom:8px">
        <div class="table-wrap" style="max-height:420px;overflow-y:auto"><table class="data-table">
          <thead><tr><th>Producto</th><th>Mayorista /kg</th><th>Minorista /kg</th></tr></thead>
          <tbody id="jl-sisap-body"></tbody>
        </table></div>
        <p class="caption">Fuente: <a href="${an.escHtml(datos.url)}" target="_blank" rel="noopener">boletín SISAP Puno</a>${datos.fecha ? `, al ${an.escHtml(datos.fecha)}` : ""}.</p>
      </div>` : ""}
  `;

  if (globalThis.L) {
    const map = globalThis.L.map("jl-map").setView([-15.49, -70.133], 13.5);
    globalThis.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap" }).addTo(map);
    const camino = [inicioCoords, ...ruta.map((p) => [p.lat, p.lon])];
    if (camino.length > 1) globalThis.L.polyline(camino, { color: "#182448", weight: 3, opacity: 0.7 }).addTo(map);
    globalThis.L.circleMarker(inicioCoords, { radius: 8, fillColor: "#D7A25A", color: "#fff", weight: 2, fillOpacity: 1 }).bindPopup("Punto de partida").addTo(map);
    for (const p of jl.PUNTOS) {
      const sel = juliacaState.elegidos.includes(p.nombre);
      const col = sel ? (p.tipo === "Supermercado" ? "#182448" : "#D64550") : "#5E6B7D";
      globalThis.L.circleMarker([p.lat, p.lon], { radius: sel ? 8 : 5, fillColor: col, color: "#fff", weight: 1, fillOpacity: sel ? 0.95 : 0.6 })
        .bindPopup(`<b>${an.escHtml(p.nombre)}</b><br>${an.escHtml(p.tipo)}`).addTo(map);
    }
  }

  cont.querySelector("#jl-inicio").onchange = (e) => { juliacaState.inicio = e.target.value; renderJuliaca(cont, ctx); };
  cont.querySelectorAll(".jl-chk").forEach((c) => {
    c.onchange = () => {
      juliacaState.elegidos = [...cont.querySelectorAll(".jl-chk:checked")].map((x) => x.value);
      renderJuliaca(cont, ctx);
    };
  });

  const pintarSisap = (filtro = "") => {
    const body = cont.querySelector("#jl-sisap-body");
    if (!body || !datos?.filas) return;
    const t = filtro.trim().toLowerCase();
    const rows = t ? datos.filas.filter((f) => f.producto.toLowerCase().includes(t)) : datos.filas;
    body.innerHTML = rows.map((f) => `<tr><td>${an.escHtml(f.producto)}</td><td>${f.mayorista != null ? an.escHtml(an.fmt(f.mayorista, ctx.moneda)) : "—"}</td><td>${f.minorista != null ? an.escHtml(an.fmt(f.minorista, ctx.moneda)) : "—"}</td></tr>`).join("");
  };
  pintarSisap();
  const buscEl = cont.querySelector("#jl-buscar");
  if (buscEl) buscEl.oninput = (e) => pintarSisap(e.target.value);

  cont.querySelector("#jl-comp").onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = `<span class="ms">hourglass_top</span> Consultando…`;
    presupuesto = Number(cont.querySelector("#jl-pres").value || 0);
    const conPv = juliacaState.elegidos.includes("Plaza Vea · Real Plaza");
    let pvRes = {};
    if (conPv) {
      const r = await fetch("/api/precios", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pais: "PE", consultas: lista.map(([p]) => p), tiendas: [jl.PLAZA_VEA] }),
      }).then((x) => x.json()).catch(() => ({}));
      pvRes = r.resultados || {};
    }
    const filas = lista.map(([prod, cant]) => {
      const sis = !hayError && datos?.filas ? jl.buscarSisap(prod, datos.filas) : [];
      const pv = pvRes[prod] || [];
      const mP = sis[0]?.minorista ?? null;
      const pvP = pv[0]?.precio ?? null;
      const subM = mP != null ? mP * cant : null;
      const subPv = pvP != null ? pvP * cant : null;
      let mejor = "—";
      if (subM != null && subPv != null) mejor = subM <= subPv ? "Mercado" : "Plaza Vea";
      else if (subM != null) mejor = "Mercado";
      else if (subPv != null) mejor = "Plaza Vea";
      return { prod, cant, mP, mNom: sis[0]?.producto || "", pvP, pvNom: pv[0]?.producto || "", pvUrl: pv[0]?.url || "", mejor, subMejor: Math.min(subM ?? Infinity, subPv ?? Infinity) };
    });
    const total = filas.reduce((s, f) => s + (Number.isFinite(f.subMejor) ? f.subMejor : 0), 0);
    const dif = presupuesto - total;
    cont.querySelector("#jl-comp-res").innerHTML = `
      <div class="grid-3" style="margin-bottom:10px">
        <div class="metric"><div class="metric-label">Combinando</div><div class="metric-val">${an.escHtml(an.fmt(total, ctx.moneda))}</div></div>
        <div class="metric"><div class="metric-label">${dif >= 0 ? "Te sobra" : "Te pasas"}</div><div class="metric-val">${an.escHtml(an.fmt(Math.abs(dif), ctx.moneda))}</div></div>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Producto</th><th>Cant.</th><th>Mercado /kg</th><th>Plaza Vea</th><th>Conviene</th></tr></thead>
        <tbody>${filas.map((f) => `<tr><td>${an.escHtml(f.prod)}</td><td>${f.cant}</td><td>${f.mP != null ? `${an.escHtml(an.fmt(f.mP, ctx.moneda))} <span class="caption">${an.escHtml(f.mNom)}</span>` : "—"}</td><td>${f.pvP != null ? `<a href="${an.escHtml(f.pvUrl)}" target="_blank">${an.escHtml(an.fmt(f.pvP, ctx.moneda))}</a>` : "—"}</td><td><b>${f.mejor}</b></td></tr>`).join("")}</tbody>
      </table></div>
    `;
    btn.disabled = false;
    btn.innerHTML = `<span class="ms">search</span> Comparar en Juliaca`;
  };
}

export function render(cont, ctx, sub = "comparar") {
  const sec = ["cerca", "comparar", "mercados", "historial"].includes(sub) ? sub : "comparar";
  cont.innerHTML = `
    ${ui.encabezadoHtml("Compras inteligentes", "Dónde te conviene comprar lo de tu lista.")}
    <div class="seg-tabs">
      <button type="button" class="seg-btn ${sec === "cerca" ? "active" : ""}" data-tab="cerca"><span class="ms">near_me</span> Tiendas cerca</button>
      <button type="button" class="seg-btn ${sec === "comparar" ? "active" : ""}" data-tab="comparar"><span class="ms">compare_arrows</span> Comparar precios</button>
      <button type="button" class="seg-btn ${sec === "mercados" ? "active" : ""}" data-tab="mercados"><span class="ms">storefront</span> Mercados de Juliaca</button>
      <button type="button" class="seg-btn ${sec === "historial" ? "active" : ""}" data-tab="historial"><span class="ms">monitoring</span> Historial</button>
    </div>
    <div id="comp-sub"></div>
  `;
  cont.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => ctx.ir("compras", b.dataset.tab);
  });
  const subEl = cont.querySelector("#comp-sub");
  if (sec === "cerca") renderCerca(subEl, ctx);
  else if (sec === "mercados") renderJuliaca(subEl, ctx);
  else if (sec === "historial") renderHistorialPrecios(subEl, ctx);
  else renderComparar(subEl, ctx);
}
