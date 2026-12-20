// Revisión automática de cómo se ve la app en un teléfono.
// Uso: abre la app con el ancho de un teléfono (375 o 320 px), pega este archivo en la consola
// del navegador y llama  await revisarMovil()  — recorre cada sección y devuelve los problemas.
// Revisa: que nada se salga del ancho de la pantalla, que los textos no sean diminutos,
// que los botones se puedan tocar con el dedo y que los campos no hagan zoom en iPhone.
async function revisarMovil() {
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const W = window.innerWidth;
  const dentroDeScroll = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden") return true;
    }
    return false;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !el.closest(".sidebar:not(.open)");
  };
  const revisarPagina = (nombre) => {
    const prob = [];
    if (document.documentElement.scrollWidth > W + 1) prob.push(`la página es más ancha que la pantalla (${document.documentElement.scrollWidth}px de ${W}px)`);
    document.querySelectorAll("#app-content *, .tabbar *, .mobile-bar *").forEach((el) => {
      if (!visible(el) || dentroDeScroll(el)) return;
      const r = el.getBoundingClientRect();
      if (r.right > W + 1 || r.left < -1) prob.push(`se sale de la pantalla: <${el.tagName.toLowerCase()} class="${el.className}">`);
    });
    document.querySelectorAll("#app-content *, .tabbar *").forEach((el) => {
      if (!visible(el) || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 10.5) prob.push(`texto muy pequeño (${fs}px): «${el.textContent.trim().slice(0, 30)}»`);
    });
    document.querySelectorAll("#app-content button, .tabbar button, .mobile-bar button").forEach((el) => {
      if (!visible(el)) return;
      const r = el.getBoundingClientRect();
      if (r.height < 30) prob.push(`botón difícil de tocar (${Math.round(r.height)}px de alto): «${el.textContent.trim().slice(0, 25)}»`);
    });
    document.querySelectorAll("#app-content input:not([type=checkbox]):not([type=radio]), #app-content select, #app-content textarea").forEach((el) => {
      if (visible(el) && parseFloat(getComputedStyle(el).fontSize) < 16) prob.push(`campo con letra menor a 16px (el iPhone hace zoom): ${el.id || el.name || el.className}`);
    });
    return { pagina: nombre, problemas: [...new Set(prob)] };
  };
  const resultados = [];
  const ids = [...document.querySelectorAll(".tabbar .tab")].map((t) => t.dataset.nav);
  if (!ids.length || !document.querySelector(".tabbar").getBoundingClientRect().height) {
    return [{ pagina: "general", problemas: ["no se ve la barra de pestañas del teléfono"] }];
  }
  for (const id of ids) {
    const t = document.querySelector(`.tabbar .tab[data-nav="${id}"]`);
    t.click();
    await espera(900);
    resultados.push(revisarPagina(t.textContent.trim()));
    // Los botones de sub-sección se vuelven a dibujar en cada clic: se buscan de nuevo por su texto.
    const subs = [...document.querySelectorAll("#app-content .seg-btn:not(.active)")].map((s) => s.textContent.trim());
    for (const texto of subs) {
      const s = [...document.querySelectorAll("#app-content .seg-btn")].find((b) => b.textContent.trim() === texto);
      if (!s) continue;
      s.click();
      await espera(700);
      resultados.push(revisarPagina(`${t.textContent.trim()} › ${texto}`));
    }
  }
  document.querySelector('.nav-item[data-nav="ajustes"]')?.click();
  await espera(900);
  resultados.push(revisarPagina("Ajustes"));
  return resultados;
}
