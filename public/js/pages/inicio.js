import {
  COLOR_AHORRO, COLOR_ANIL, COLOR_GASTO, COLOR_HUESO, COLOR_INGRESO, DIAS_SEMANA,
} from "../config.js";
import * as an from "../analisis.js";
import * as db from "../db.js";
import * as ui from "../ui.js";

let ultimoAnotado = null;

function renderResumen(cont, ctx) {
  if (!ctx.df.length) {
    cont.innerHTML = `
      ${ui.encabezadoHtml("Bienvenido a tu Planificador", "Ordena tu dinero en tres pasos, o anota tu primer gasto ahora.")}
      ${bloqueAnotarHtml()}
      <h3 style="margin:1.2rem 0 .7rem">O empieza paso a paso</h3>
      <div class="grid-3">
        <div class="hoja">
          <div class="paso-onb">1</div>
          <h4 style="margin:0 0 .3rem">Elige tu país</h4>
          <p class="caption">Ajusta la moneda y las tiendas para comparar precios.</p>
          <div class="hoja-footer"><button type="button" data-nav="ajustes"><span class="ms">settings</span> Ir a Ajustes</button></div>
        </div>
        <div class="hoja">
          <div class="paso-onb">2</div>
          <h4 style="margin:0 0 .3rem">Prueba con ejemplos</h4>
          <p class="caption">Tres meses de datos, presupuestos, metas y gastos fijos.</p>
          <button type="button" class="btn btn-primary" id="btn-cargar-ej-onb"><span class="ms">bolt</span> Cargar datos de ejemplo</button>
        </div>
        <div class="hoja">
          <div class="paso-onb">3</div>
          <h4 style="margin:0 0 .3rem">O registra lo tuyo</h4>
          <p class="caption">Escribe «almuerzo 15 ayer» y la app lo entiende.</p>
          <div class="hoja-footer"><button type="button" data-nav="movimientos"><span class="ms">edit_note</span> Registrar movimientos</button></div>
        </div>
      </div>
    `;
    enlazarAnotar(cont, ctx);
    cont.querySelector("#btn-cargar-ej-onb").onclick = async (e) => {
      e.target.disabled = true;
      await db.cargarDatosEjemplo(ctx.hoy);
      ui.toast("Datos de ejemplo cargados.");
      ctx.refrescar();
    };
    cont.querySelectorAll("[data-nav]").forEach((b) => {
      b.onclick = () => ctx.ir(b.dataset.nav);
    });
    return;
  }

  const [ingresos, gastos, saldo] = an.totales(ctx.d);
  const proy = ctx.esMes ? an.proyeccionMes(ctx.d, ctx.periodo, ctx.hoy) : null;
  const etiquetaHero = ctx.esMesActual ? "Te queda este mes" : ctx.esMes ? "Te quedó" : "Saldo de todo el historial";
  let notaHero = "";
  if (proy && saldo > 0) {
    notaHero = `Puedes gastar <b>${an.escHtml(an.fmt(proy.disponibleDia, ctx.moneda))} por día</b> durante los ${proy.restantes} días que quedan.`;
  } else if (saldo < 0) {
    notaHero = `Gastaste <b>${an.escHtml(an.fmt(-saldo, ctx.moneda))}</b> más de lo que ganaste.`;
  } else if (ingresos === 0) {
    notaHero = "Anota tu sueldo u otros ingresos para saber cuánto te queda.";
  } else {
    notaHero = `Ahorraste el <b>${((saldo / ingresos) * 100).toFixed(0)}%</b> de lo que ganaste.`;
  }
  const ahorroPct = ingresos ? `${((saldo / ingresos) * 100).toFixed(0)}%` : "—";

  let barraHero = "";
  if (ingresos) {
    const pct = gastos / ingresos;
    const col = pct < 0.85 ? "#5FE3BE" : pct <= 1 ? "#F3C98B" : "#FF8A92";
    barraHero = ui.barraHtml("Gastado de lo que ganaste", gastos, ingresos, `${(pct * 100).toFixed(0)}%`, col);
  }
  let pieHero = "";
  if (proy) {
    const exceso = proy.proyectado > ingresos;
    pieHero = `<div class="hero-nota">A este ritmo terminarás el mes gastando <b>${an.escHtml(an.fmt(proy.proyectado, ctx.moneda))}</b><br>
      <span class="chip ${exceso ? "mal" : "ok"}">${exceso ? "más de lo que ganas" : "dentro de lo que ganas"}</span></div>`;
  } else if (ctx.dPrev && ctx.dPrev.length) {
    const [, gasP] = an.totales(ctx.dPrev);
    if (gasP) {
      const dif = ((gastos - gasP) / gasP) * 100;
      pieHero = `<div class="hero-nota">Gastaste ${Math.abs(dif).toFixed(0)}% ${dif > 0 ? "más" : "menos"} que el mes anterior.</div>`;
    }
  }

  // Avisos
  const [diag] = an.analizar(ctx.d, ctx.dPrev, ctx.esMes ? ctx.presupuestos : {}, ctx.metas, ctx.moneda, proy, ctx.hoy);
  let itemsAviso = diag.filter(([n]) => n === "error" || n === "warning").slice(0, 3);
  if (!itemsAviso.length) itemsAviso = [["ok", "**Vas bien:** nada que corregir en este periodo."]];
  const mes = ctx.hoy.slice(0, 7);
  const pendientes = ctx.recurrentes.filter((r) => r.activo && (!r.ultimo_mes || r.ultimo_mes < mes));
  if (pendientes.length) {
    const lista = an.enumerar(pendientes.slice(0, 3).map((f) => `${f.descripcion} el día ${f.dia} (${an.fmt(f.monto, ctx.moneda, 0)})`));
    itemsAviso.push(["info", `**Por pagar este mes:** ${lista}.`]);
  }
  const iconosAviso = { error: "error", warning: "warning", ok: "check_circle", success: "check_circle", info: "event_repeat" };
  const avisosHtml = itemsAviso
    .map(([nivel, txt]) => {
      const cls = nivel === "success" ? "ok" : nivel;
      return `<div class="aviso ${cls}"><div class="aviso-ico"><span class="ms">${iconosAviso[nivel] || "info"}</span></div><div>${an.inlineMarkdown(txt)}</div></div>`;
    })
    .join("");

  // En qué se va
  const porCat = an.gastoPorCategoria(ctx.d);
  const totalCat = porCat.reduce((s, [, v]) => s + v, 0);
  const presMes = ctx.esMes ? ctx.presupuestos : {};
  let catsHtml = `<p class="caption">Todavía no hay gastos en este periodo.</p>`;
  if (porCat.length) {
    catsHtml = porCat
      .slice(0, 5)
      .map(([cat, monto]) => {
        const lim = presMes[cat];
        return lim
          ? ui.barraHtml(cat, monto, lim, `${an.fmt(monto, ctx.moneda, 0)} de ${an.fmt(lim, ctx.moneda, 0)}`)
          : ui.barraHtml(cat, monto, totalCat, `${an.fmt(monto, ctx.moneda, 0)}, ${((monto / totalCat) * 100).toFixed(0)}%`, COLOR_ANIL);
      })
      .join("");
  }

  // Últimos movimientos
  const ultimosHtml = ctx.d.length
    ? ctx.d.slice(0, 4).map((f) => {
        const signo = f.tipo === "Ingreso" ? "+" : "";
        const clase = f.tipo === "Ingreso" ? "ing" : "gas";
        const [, mm, dd] = f.fecha.split("-");
        const medTxt = f.medio === "Efectivo" ? "" : `, ${f.medio}`;
        return `<div class="mov"><div>${an.escHtml(f.descripcion || f.categoria)}<small>${an.escHtml(`${f.categoria}, ${dd}/${mm}${medTxt}`)}</small></div>
          <div class="m ${clase}">${signo}${an.escHtml(an.fmt(f.monto, ctx.moneda))}</div></div>`;
      }).join("")
    : `<p class="caption">No hay movimientos en este periodo.</p>`;

  // Metas
  let metasHtml = `<p class="caption">Ponle nombre y monto a algo que quieras lograr: un viaje, un fondo de emergencia.</p>`;
  if (ctx.metas.length) {
    const ahorrado = ctx.metas.reduce((s, m) => s + Number(m.ahorrado || 0), 0);
    const objetivo = ctx.metas.reduce((s, m) => s + Number(m.objetivo || 0), 0);
    const pctM = objetivo ? ((ahorrado / objetivo) * 100).toFixed(0) : "0";
    metasHtml = `
      <div class="metas-total"><b>${an.escHtml(an.fmt(ahorrado, ctx.moneda, 0))}</b> ahorrados de ${an.escHtml(an.fmt(objetivo, ctx.moneda, 0))} entre tus ${ctx.metas.length} metas<span>${pctM}%</span></div>
      ${ctx.metas.slice(0, 4).map((m) => ui.barraHtml(m.nombre, m.ahorrado, m.objetivo, `${an.fmt(m.ahorrado, ctx.moneda, 0)} de ${an.fmt(m.objetivo, ctx.moneda, 0)}`, COLOR_AHORRO)).join("")}
    `;
  }

  cont.innerHTML = `
    <div class="hoja hoja-principal">
      <div class="hero-et">${etiquetaHero}</div>
      <div class="hero-cifra ${saldo < 0 ? "neg" : ""}">${an.escHtml(an.fmt(saldo, ctx.moneda))}</div>
      <div class="hero-nota">${notaHero}</div>
      <div class="resumen3">
        <div>Ganaste<b>${an.escHtml(an.fmt(ingresos, ctx.moneda, 0))}</b></div>
        <div>Gastaste<b>${an.escHtml(an.fmt(gastos, ctx.moneda, 0))}</b></div>
        <div>Ahorro<b>${ahorroPct}</b></div>
      </div>
      ${barraHero}
      ${pieHero}
    </div>

    ${bloqueAnotarHtml()}

    <div class="hoja">
      <h5 class="hoja-title">Para tener en cuenta</h5>
      <div class="avisos">${avisosHtml}</div>
      <div class="hoja-footer"><button type="button" data-nav="asistente"><span class="ms">smart_toy</span> Pedir consejos al asistente</button></div>
    </div>

    <div class="hoja">
      <h5 class="hoja-title">En qué se te va el dinero</h5>
      ${catsHtml}
      <div class="hoja-footer">
        ${!Object.keys(presMes).length && ctx.esMes
          ? `<button type="button" data-nav="plan"><span class="ms">add</span> Ponte un límite por categoría</button>`
          : `<button type="button" data-sec="graficos"><span class="ms">bar_chart</span> Ver todos los gráficos</button>`}
      </div>
    </div>

    <div class="hoja">
      <h5 class="hoja-title">Lo último que anotaste</h5>
      ${ultimosHtml}
      <div class="hoja-footer"><button type="button" data-nav="movimientos"><span class="ms">receipt_long</span> Ver todos y editar</button></div>
    </div>

    <div class="hoja">
      <h5 class="hoja-title">Tus metas</h5>
      ${metasHtml}
      <div class="hoja-footer"><button type="button" data-nav="plan" data-sub="metas"><span class="ms">flag</span> ${ctx.metas.length ? "Ver mis metas" : "Crear una meta"}</button></div>
    </div>
  `;

  enlazarAnotar(cont, ctx);
  cont.querySelectorAll("[data-nav]").forEach((b) => {
    b.onclick = () => ctx.ir(b.dataset.nav, b.dataset.sub);
  });
  cont.querySelectorAll("[data-sec]").forEach((b) => {
    b.onclick = () => ctx.ir("inicio", b.dataset.sec);
  });
}

function bloqueAnotarHtml() {
  let notaUlt = "";
  if (ultimoAnotado) {
    const [, mm, dd] = ultimoAnotado.fecha.split("-");
    const med = ultimoAnotado.medio === "Efectivo" ? "efectivo" : `con ${ultimoAnotado.medio}`;
    notaUlt = `
      <div class="row" style="margin-top:8px;justify-content:space-between;font-size:.88rem">
        <span><span class="ms" style="color:var(--totora)">check_circle</span> ${ultimoAnotado.tipo} de <b>${an.escHtml(an.fmt(ultimoAnotado.monto, ultimoAnotado.moneda))}</b> en ${an.escHtml(ultimoAnotado.categoria)}, «${an.escHtml(ultimoAnotado.descripcion)}», ${an.escHtml(med)}, el ${dd}/${mm}.</span>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-deshacer-anotar"><span class="ms">undo</span> Deshacer</button>
      </div>
    `;
  }
  return `
    <div class="hoja">
      <label for="inp-anotar" style="font-size:.85rem;color:var(--gris);margin-bottom:5px">Anota un gasto o ingreso</label>
      <div class="row">
        <input id="inp-anotar" class="input flex-1" type="text" placeholder="Ej. menú 12 yape, taxi 8 ayer, sueldo 2500">
        <button type="button" class="btn btn-primary" id="btn-anotar"><span class="ms">add</span> Anotar</button>
      </div>
      <div class="caption">Escribe como lo dirías. Detecto monto, fecha (hoy, ayer, 05/12), categoría y medio (yape, plin, tarjeta, efectivo).</div>
      ${notaUlt}
    </div>
  `;
}

function enlazarAnotar(cont, ctx) {
  const inp = cont.querySelector("#inp-anotar");
  const btn = cont.querySelector("#btn-anotar");
  const ejecutar = async () => {
    const txt = inp.value.trim();
    if (!txt) return;
    const fila = an.interpretarLinea(txt, ctx.hoy);
    if (!fila) {
      ui.toast("No encontré un monto. Prueba así: «almuerzo 15» o «pasaje 2.50 ayer».", "help");
      return;
    }
    btn.disabled = true;
    await db.agregarMovimientos([fila]);
    const nuevo = db.estado().movimientos[0];
    ultimoAnotado = { ...fila, id: nuevo?.id, moneda: ctx.moneda };
    ui.toast(`${fila.tipo} guardado.`);
    ctx.refrescar();
  };
  btn.onclick = ejecutar;
  inp.onkeydown = (e) => {
    if (e.key === "Enter") ejecutar();
  };
  const btnUndo = cont.querySelector("#btn-deshacer-anotar");
  if (btnUndo && ultimoAnotado?.id) {
    btnUndo.onclick = async () => {
      await db.aplicarCambiosMovimientos([], [], [ultimoAnotado.id]);
      ultimoAnotado = null;
      ui.toast("Listo, lo quité.", "undo");
      ctx.refrescar();
    };
  }
}

function renderGraficos(cont, ctx) {
  if (!ctx.df.length) {
    cont.innerHTML = `<div class="vacio">Registra algunos movimientos para ver los gráficos.</div>`;
    return;
  }
  const gastos = ctx.d.filter((m) => m.tipo === "Gasto");
  const [ingresos] = an.totales(ctx.d);
  const top = [...gastos].sort((a, b) => b.monto - a.monto).slice(0, 6);
  const porMedio = an.gastoPorMedio(ctx.d);
  const totalMed = porMedio.reduce((s, [, v]) => s + v, 0);
  const digital = porMedio.filter(([m]) => m !== "Efectivo").reduce((s, [, v]) => s + v, 0);
  const credito = Number(Object.fromEntries(porMedio)["Tarjeta de crédito"] || 0);
  let notaMedio = "";
  if (porMedio.length === 1) {
    notaMedio = `Todo lo de este periodo figura como ${porMedio[0][0].toLowerCase()}. Al anotar, agrega «yape», «plin» o «tarjeta» para ver con qué pagas de verdad.`;
  } else if (totalMed) {
    notaMedio = `El ${((digital / totalMed) * 100).toFixed(0)}% de tus gastos fue sin efectivo.`;
  }
  if (credito) notaMedio += ` Con tarjeta de crédito gastaste ${an.fmt(credito, ctx.moneda)}: recuerda pagarla completa para no pagar intereses.`;

  cont.innerHTML = `
    ${ctx.esMes ? `
      <div class="hoja">
        <h5 class="hoja-title">Cómo vas gastando en el mes</h5>
        <div class="chart-box"><canvas id="ch-ritmo"></canvas></div>
      </div>` : ""}
    <div class="grid-2">
      <div class="hoja">
        <h5 class="hoja-title">Distribución de gastos</h5>
        ${gastos.length ? `<div class="chart-box"><canvas id="ch-dona"></canvas></div>` : `<p class="caption">No hay gastos en este periodo.</p>`}
      </div>
      <div class="hoja">
        <h5 class="hoja-title">Gasto frente a presupuesto</h5>
        ${gastos.length ? `<div class="chart-box"><canvas id="ch-cat"></canvas></div>` : `<p class="caption">No hay gastos en este periodo.</p>`}
      </div>
    </div>
    <div class="grid-2">
      <div class="hoja">
        <h5 class="hoja-title">¿Qué días gastas más?</h5>
        ${gastos.length ? `<div class="chart-box"><canvas id="ch-dias"></canvas></div>` : `<p class="caption">No hay gastos en este periodo.</p>`}
      </div>
      <div class="hoja">
        <h5 class="hoja-title">Gastos más grandes</h5>
        ${top.length ? `
          <div class="table-wrap"><table class="data-table">
            <thead><tr><th>Fecha</th><th>Categoría</th><th>Descripción</th><th>Monto</th></tr></thead>
            <tbody>${top.map((r) => `<tr><td>${r.fecha}</td><td>${an.escHtml(r.categoria)}</td><td>${an.escHtml(r.descripcion)}</td><td><b>${an.escHtml(an.fmt(r.monto, ctx.moneda))}</b></td></tr>`).join("")}</tbody>
          </table></div>` : `<p class="caption">No hay gastos en este periodo.</p>`}
      </div>
    </div>
    <div class="hoja">
      <h5 class="hoja-title">¿Con qué pagas?</h5>
      ${gastos.length ? `<div class="chart-box" style="height:200px"><canvas id="ch-medios"></canvas></div><p class="caption">${an.escHtml(notaMedio)}</p>` : `<p class="caption">No hay gastos en este periodo.</p>`}
    </div>
    <h3 style="margin:1.2rem 0 .2rem">Evolución mensual</h3>
    <p class="caption" style="margin-bottom:.8rem">Todo el historial, sin importar el periodo elegido.</p>
    <div class="grid-2">
      <div class="hoja">
        <h5 class="hoja-title">Ingresos vs. gastos</h5>
        <div class="chart-box"><canvas id="ch-evol"></canvas></div>
      </div>
      <div class="hoja">
        <h5 class="hoja-title">Saldo de cada mes</h5>
        <div class="chart-box"><canvas id="ch-saldo"></canvas></div>
      </div>
    </div>
  `;

  if (ctx.esMes) {
    const dias = an.diasDelMes(ctx.periodo);
    const porDia = Array(dias).fill(0);
    let ultimoDia = 1;
    for (const g of gastos) {
      const d = Number(g.fecha.slice(8, 10));
      if (d >= 1 && d <= dias) {
        porDia[d - 1] += Number(g.monto);
        if (d > ultimoDia) ultimoDia = d;
      }
    }
    const labels = [];
    const acum = [];
    let suma = 0;
    for (let i = 0; i < ultimoDia; i++) {
      suma += porDia[i];
      labels.push(String(i + 1));
      acum.push(suma);
    }
    const datasets = [{ label: "Acumulado", data: acum, borderColor: COLOR_GASTO, backgroundColor: "rgba(214,69,80,0.14)", fill: true, stepped: true, tension: 0 }];
    if (ingresos) datasets.push({ label: "Ingresos", data: Array(labels.length).fill(ingresos), borderColor: COLOR_INGRESO, borderDash: [6, 4], pointRadius: 0 });
    const totalPres = Object.values(ctx.presupuestos).reduce((s, v) => s + Number(v || 0), 0);
    if (totalPres) datasets.push({ label: "Presupuesto", data: Array(labels.length).fill(totalPres), borderColor: COLOR_HUESO, borderDash: [5, 5], pointRadius: 0 });
    ui.dibujarGrafico(cont.querySelector("#ch-ritmo"), { type: "line", data: { labels, datasets }, options: { responsive: true, maintainAspectRatio: false } });
  }

  if (gastos.length) {
    const porCat = an.gastoPorCategoria(ctx.d);
    const paleta = ["#0E6C74", "#00A884", "#182448", "#D7A25A", "#D64550", "#5B8DB8", "#8E6BB8", "#7C8799", "#B5835A"];
    ui.dibujarGrafico(cont.querySelector("#ch-dona"), {
      type: "doughnut",
      data: { labels: porCat.map(([c]) => c), datasets: [{ data: porCat.map(([, v]) => v), backgroundColor: paleta }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "58%" },
    });

    const barDs = [{ label: "Gastado", data: porCat.map(([, v]) => v), backgroundColor: COLOR_GASTO, borderRadius: 4 }];
    if (ctx.esMes && Object.keys(ctx.presupuestos).length) {
      barDs.push({ label: "Presupuesto", data: porCat.map(([c]) => ctx.presupuestos[c] || 0), backgroundColor: "rgba(24,36,72,0.28)", borderRadius: 4 });
    }
    ui.dibujarGrafico(cont.querySelector("#ch-cat"), {
      type: "bar",
      data: { labels: porCat.map(([c]) => c), datasets: barDs },
      options: { indexAxis: "y", responsive: true, maintainAspectRatio: false },
    });

    const diasTotals = Array(7).fill(0);
    for (const g of gastos) {
      const f = an.fechaDesdeISO(g.fecha);
      if (f) {
        const idx = (f.getDay() + 6) % 7;
        diasTotals[idx] += Number(g.monto);
      }
    }
    ui.dibujarGrafico(cont.querySelector("#ch-dias"), {
      type: "bar",
      data: { labels: DIAS_SEMANA, datasets: [{ label: "Gastado", data: diasTotals, backgroundColor: COLOR_AHORRO, borderRadius: 5 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    });

    ui.dibujarGrafico(cont.querySelector("#ch-medios"), {
      type: "bar",
      data: { labels: porMedio.map(([m]) => m), datasets: [{ label: "Gastado", data: porMedio.map(([, v]) => v), backgroundColor: COLOR_ANIL, borderRadius: 4 }] },
      options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    });
  }

  // Evolución mensual
  const porMes = {};
  for (const m of ctx.df) {
    const mes = m.fecha.slice(0, 7);
    if (!porMes[mes]) porMes[mes] = { ing: 0, gas: 0 };
    if (m.tipo === "Ingreso") porMes[mes].ing += Number(m.monto);
    else if (m.tipo === "Gasto") porMes[mes].gas += Number(m.monto);
  }
  const meses = Object.keys(porMes).sort();
  const etMeses = meses.map((m) => an.etiquetaMes(m));
  ui.dibujarGrafico(cont.querySelector("#ch-evol"), {
    type: "bar",
    data: {
      labels: etMeses,
      datasets: [
        { label: "Ingreso", data: meses.map((m) => porMes[m].ing), backgroundColor: COLOR_INGRESO, borderRadius: 4 },
        { label: "Gasto", data: meses.map((m) => porMes[m].gas), backgroundColor: COLOR_GASTO, borderRadius: 4 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false },
  });
  ui.dibujarGrafico(cont.querySelector("#ch-saldo"), {
    type: "line",
    data: {
      labels: etMeses,
      datasets: [{ label: "Saldo", data: meses.map((m) => porMes[m].ing - porMes[m].gas), borderColor: COLOR_AHORRO, backgroundColor: COLOR_AHORRO, tension: 0.2 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
  });
}

export function render(cont, ctx, sub = "resumen") {
  const sec = sub === "graficos" ? "graficos" : "resumen";
  if (!ctx.df.length) {
    renderResumen(cont, ctx);
    return;
  }
  const nombre = ctx.ajustes.nombre;
  const titulo = nombre ? `Hola, ${nombre}` : "Tu resumen";
  const desc = `Así va tu dinero en <b>${an.escHtml(ctx.esMes ? ctx.etiqueta.toLowerCase() : ctx.etiqueta)}</b>.`;
  cont.innerHTML = `
    ${ui.encabezadoHtml(titulo, desc)}
    <div class="seg-tabs">
      <button type="button" class="seg-btn ${sec === "resumen" ? "active" : ""}" data-tab="resumen"><span class="ms">space_dashboard</span> Resumen</button>
      <button type="button" class="seg-btn ${sec === "graficos" ? "active" : ""}" data-tab="graficos"><span class="ms">bar_chart</span> Gráficos</button>
    </div>
    <div id="inicio-sub"></div>
  `;
  cont.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => ctx.ir("inicio", b.dataset.tab);
  });
  const subCont = cont.querySelector("#inicio-sub");
  if (sec === "graficos") renderGraficos(subCont, ctx);
  else renderResumen(subCont, ctx);
}
