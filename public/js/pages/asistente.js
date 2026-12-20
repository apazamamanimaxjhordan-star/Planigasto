import * as an from "../analisis.js";
import * as ui from "../ui.js";

const PREGUNTAS = [
  "¿En qué estoy gastando de más?",
  "Hazme un plan para ahorrar 20% el próximo mes",
  "¿Cuánto debería tener en mi fondo de emergencia?",
  "Ideas para gastar menos en comida",
];

let historialChat = [];
const informesPorPeriodo = {};

function bloqueSinClave(ctx) {
  return `
    ${ui.alertaHtml("info", "Esta función usa Claude. Pega tu API Key en <b>Ajustes</b> o configúrala en las variables de entorno de Netlify (<code>ANTHROPIC_API_KEY</code>).", "key")}
    <button type="button" class="btn btn-sm" id="asist-ir-aj"><span class="ms">settings</span> Ir a Ajustes</button>
  `;
}

function renderDiagnostico(cont, ctx, proy) {
  const [diag, rec] = an.analizar(
    ctx.d, ctx.dPrev, ctx.esMes ? ctx.presupuestos : {}, ctx.metas, ctx.moneda, proy, ctx.hoy,
  );
  const b = an.desglose503020(ctx.d);
  const reglas503020 = b === null
    ? `<p class="caption">Registra ingresos para ver tu distribución.</p>`
    : [
        ["Necesidades", "necesidades", 50, false],
        ["Deseos", "deseos", 30, false],
        ["Ahorro", "ahorro", 20, true],
      ].map(([nom, key, ideal, min]) => {
        const val = b[key];
        const ok = min ? val >= ideal : val <= ideal;
        return ui.barraHtml(nom, Math.max(val, 0), 100, `${val.toFixed(1)}% (ideal ${min ? "≥" : "≤"} ${ideal}%)`, ok ? "#00896C" : "#D7A25A");
      }).join("");

  cont.innerHTML = `
    <div class="grid-2">
      <div>
        ${diag.map(([nivel, txt]) => ui.alertaHtml(nivel, an.inlineMarkdown(txt))).join("")}
      </div>
      <div>
        <div class="hoja">
          <h5 class="hoja-title">Recomendaciones</h5>
          <ol style="margin:0;padding-left:18px;font-size:.92rem">${rec.map((r) => `<li style="margin-bottom:6px">${an.inlineMarkdown(r)}</li>`).join("")}</ol>
        </div>
        <div class="hoja">
          <h5 class="hoja-title">Regla 50/30/20</h5>
          ${reglas503020}
        </div>
        <p class="caption">Motor de reglas local: funciona sin internet y sin API.</p>
      </div>
    </div>
  `;
}

function renderChat(cont, ctx, contexto) {
  if (!ctx.iaActiva) {
    cont.innerHTML = `<div class="hoja">${bloqueSinClave(ctx)}</div>`;
    cont.querySelector("#asist-ir-aj").onclick = () => ctx.ir("ajustes");
    return;
  }

  const pintarMensajes = () => {
    cont.innerHTML = `
      <div class="hoja">
        ${!historialChat.length ? `
          <p class="caption">Pregúntame sobre tus finanzas. Conozco tu resumen del periodo elegido.</p>
          <div class="grid-2" style="margin-bottom:12px">
            ${PREGUNTAS.map((p, i) => `<button type="button" class="btn btn-sm chat-sug" data-i="${i}"><span class="ms">chat_bubble</span> ${an.escHtml(p)}</button>`).join("")}
          </div>` : ""}
        <div class="chat-box" id="chat-box">
          ${historialChat.map((m) => `
            <div class="chat-msg ${m.role}">
              <div class="chat-avatar"><span class="ms">${m.role === "user" ? "person" : "smart_toy"}</span></div>
              <div class="chat-bubble md-body">${m.role === "user" ? an.escHtml(m.content) : an.renderMarkdown(m.content)}</div>
            </div>`).join("")}
        </div>
        <div class="row">
          <input id="chat-inp" class="input flex-1" placeholder="Escribe tu pregunta…">
          <button type="button" class="btn btn-primary" id="chat-send"><span class="ms">send</span> Enviar</button>
        </div>
        ${historialChat.length ? `<div style="margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" id="chat-clear"><span class="ms">refresh</span> Nueva conversación</button></div>` : ""}
      </div>
    `;

    const box = cont.querySelector("#chat-box");
    box.scrollTop = box.scrollHeight;

    const enviar = async (texto) => {
      const pregunta = texto.trim();
      if (!pregunta) return;
      historialChat.push({ role: "user", content: pregunta });
      pintarMensajes();
      const box2 = cont.querySelector("#chat-box");
      const pend = document.createElement("div");
      pend.className = "chat-msg assistant";
      pend.innerHTML = `<div class="chat-avatar"><span class="ms">smart_toy</span></div><div class="chat-bubble">Pensando…</div>`;
      box2.appendChild(pend);
      box2.scrollTop = box2.scrollHeight;
      try {
        const res = await ctx.llamarIA("chat", { contexto, historial: historialChat.slice(-12) });
        historialChat.push({ role: "assistant", content: res.texto });
      } catch (err) {
        historialChat.push({ role: "assistant", content: `No pude responder: ${err.message}` });
      }
      pintarMensajes();
    };

    cont.querySelectorAll(".chat-sug").forEach((b) => {
      b.onclick = () => enviar(PREGUNTAS[Number(b.dataset.i)]);
    });
    const inp = cont.querySelector("#chat-inp");
    cont.querySelector("#chat-send").onclick = () => enviar(inp.value);
    inp.onkeydown = (e) => { if (e.key === "Enter") enviar(inp.value); };
    const clr = cont.querySelector("#chat-clear");
    if (clr) clr.onclick = () => { historialChat = []; pintarMensajes(); };
  };

  pintarMensajes();
}

function renderInforme(cont, ctx, contexto) {
  if (!ctx.iaActiva) {
    cont.innerHTML = `<div class="hoja">${bloqueSinClave(ctx)}</div>`;
    cont.querySelector("#asist-ir-aj").onclick = () => ctx.ir("ajustes");
    return;
  }
  const clave = ctx.periodo;
  cont.innerHTML = `
    <div style="margin-bottom:12px">
      <button type="button" class="btn btn-primary" id="inf-gen" ${ctx.d.length ? "" : "disabled"}>
        <span class="ms">auto_awesome</span> Generar informe con Claude
      </button>
    </div>
    <div id="inf-res">${informesPorPeriodo[clave] ? `<div class="hoja md-body">${an.renderMarkdown(informesPorPeriodo[clave])}</div>` : ""}</div>
  `;
  cont.querySelector("#inf-gen").onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.innerHTML = `<span class="ms">hourglass_top</span> Analizando tus finanzas…`;
    try {
      const r = await ctx.llamarIA("informe", { contexto });
      informesPorPeriodo[clave] = r.texto;
      cont.querySelector("#inf-res").innerHTML = `<div class="hoja md-body">${an.renderMarkdown(r.texto)}</div>`;
    } catch (err) {
      cont.querySelector("#inf-res").innerHTML = ui.alertaHtml("error", `No se pudo usar la IA: ${an.escHtml(err.message)}`);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span class="ms">auto_awesome</span> Generar informe con Claude`;
    }
  };
}

export function render(cont, ctx, sub = "diagnostico") {
  const sec = ["diagnostico", "chat", "informe"].includes(sub) ? sub : "diagnostico";
  const proy = ctx.esMes ? an.proyeccionMes(ctx.d, ctx.periodo, ctx.hoy) : null;
  const contexto = an.contextoFinanciero(ctx.d, ctx.etiqueta, ctx.presupuestos, ctx.metas, ctx.moneda);

  cont.innerHTML = `
    ${ui.encabezadoHtml("Asistente financiero", `Analizando: <b>${an.escHtml(ctx.etiqueta)}</b>`)}
    <div class="seg-tabs">
      <button type="button" class="seg-btn ${sec === "diagnostico" ? "active" : ""}" data-tab="diagnostico"><span class="ms">monitor_heart</span> Diagnóstico</button>
      <button type="button" class="seg-btn ${sec === "chat" ? "active" : ""}" data-tab="chat"><span class="ms">forum</span> Chat con IA</button>
      <button type="button" class="seg-btn ${sec === "informe" ? "active" : ""}" data-tab="informe"><span class="ms">description</span> Informe</button>
    </div>
    <div id="asist-sub"></div>
  `;
  cont.querySelectorAll("[data-tab]").forEach((b) => {
    b.onclick = () => ctx.ir("asistente", b.dataset.tab);
  });
  const subEl = cont.querySelector("#asist-sub");
  if (sec === "chat") renderChat(subEl, ctx, contexto);
  else if (sec === "informe") renderInforme(subEl, ctx, contexto);
  else renderDiagnostico(subEl, ctx, proy);
}
