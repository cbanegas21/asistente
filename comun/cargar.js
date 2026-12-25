/* Cargador de las páginas del asistente. La página pública es solo este cascarón: la página de verdad
   (con sus listas y notas) vive en el repo privado, asistente/<página>/pagina.html, y se trae con la llave
   limitada que ya está en este navegador (la misma de la página de aprobación). Aquí no hay datos.
   24 dic: si no hay llave o ya no sirve, y el teléfono tiene la clave de lectura (#p= en el enlace, o guardada),
   se baja la copia cifrada que está junto al cascarón (l.bin), se descifra aquí y se muestra igual, solo para leer
   (ver comun/lectura.js). */
(function () {
  "use strict";
  var yo = document.currentScript;
  var PAG = yo && yo.getAttribute("data-pagina");
  var LS; try { LS = window.localStorage; LS.getItem("x"); } catch (_) { LS = null; }
  var K = (LS && LS.getItem("aprobar_k")) || "", R = (LS && LS.getItem("aprobar_r")) || "cbanegas21/aprobar-datos";
  var h = new URLSearchParams(location.hash.slice(1).replace(/&amp;/g, "&"));
  var P = (h.get("p") || "").trim();
  if (P) { try { LS.setItem("asistente_p", P); } catch (_) {} }
  if (h.get("k") || h.get("r") || h.has("p")) {
    if (h.get("k")) { K = h.get("k"); try { LS.setItem("aprobar_k", K); } catch (_) {} }
    if (h.get("r")) { R = h.get("r"); try { LS.setItem("aprobar_r", R); } catch (_) {} }
    h.delete("k"); h.delete("r"); h.delete("p");
    var resto = h.toString();
    history.replaceState(null, "", location.pathname + location.search + (resto ? "#" + resto : ""));
  }
  if (!P) { try { P = (LS && LS.getItem("asistente_p")) || (window.sessionStorage && sessionStorage.getItem("asistente_p")) || ""; } catch (_) {} }
  var estado = document.getElementById("estado");
  function aviso(t) { if (estado) { estado.textContent = t; estado.className = "err"; } }
  // Sin llave: una cajita para pegarla (sirve la llave sola o el enlace completo que la trae).
  function pedirLlave() {
    aviso("Este navegador todavía no tiene tu llave. Pégala aquí abajo y toca Guardar.");
    if (!estado || !estado.parentNode) return;
    var caja = document.createElement("div");
    caja.style.cssText = "margin:8px 0 16px;display:flex;flex-direction:column;gap:8px";
    var inp = document.createElement("input");
    inp.type = "text"; inp.placeholder = "Pega tu llave (empieza con github_pat_)";
    inp.autocomplete = "off"; inp.autocapitalize = "off"; inp.spellcheck = false;
    inp.style.cssText = "font:inherit;padding:12px;border:1px solid var(--line,#ccc);border-radius:10px;width:100%;background:var(--card,#fff);color:var(--ink,#000)";
    var bt = document.createElement("button");
    bt.type = "button"; bt.textContent = "Guardar";
    bt.style.cssText = "font:inherit;font-weight:600;padding:12px;border:0;border-radius:10px;background:var(--accent,#1f7a62);color:#fff";
    bt.onclick = function () {
      var m = (inp.value || "").match(/github_pat_[A-Za-z0-9_]+/);
      if (!m) { aviso("Eso no parece la llave: debe empezar con github_pat_. Cópiala otra vez."); return; }
      try { LS.setItem("aprobar_k", m[0]); LS.setItem("aprobar_r", "cbanegas21/aprobar-datos"); } catch (_) { aviso("Este navegador no deja guardar la llave (¿ventana privada?)."); return; }
      location.reload();
    };
    caja.appendChild(inp); caja.appendChild(bt);
    estado.parentNode.insertBefore(caja, estado.nextSibling);
  }
  function conLectura() {
    if (window.Lectura) return Promise.resolve(window.Lectura);
    return new Promise(function (ok, mal) {
      var s = document.createElement("script");
      s.src = "../comun/lectura.js";
      s.onload = function () { window.Lectura ? ok(window.Lectura) : mal(new Error("lectura")); };
      s.onerror = function () { mal(new Error("red")); };
      document.head.appendChild(s);
    });
  }
  // Solo lectura: la copia cifrada de esta página (l.bin), descifrada aquí con la clave de lectura.
  function leerCopia() {
    if (estado) { estado.textContent = "Abriendo la copia para leer…"; estado.className = ""; }
    conLectura().then(function (L) {
      L.guardar(P);
      return L.texto("l.bin").then(function (html) {
        // La página sabe que es solo lectura (base.js no intenta guardar en GitHub) y trae el mismo descifrador.
        var marca = '<script>window.__LECTURA=1;<\/script><script src="../comun/lectura.js"><\/script>';
        var m = html.match(/<head[^>]*>/i);
        html = m ? html.slice(0, m.index + m[0].length) + marca + html.slice(m.index + m[0].length) : marca + html;
        var cuando = L.hora();
        document.open(); document.write(html); document.close();
        setTimeout(function () {
          var X = window.Lectura || L;
          X.aviso("Solo lectura" + (cuando ? ": copia del " + cuando : ""), 3500);
        }, 400);
      });
    }).catch(function (e) {
      aviso(window.Lectura ? window.Lectura.mensaje(e) : "No pude abrir la copia para leer. Revisa la conexión y recarga.");
    });
  }
  if (!LS && !P) { aviso("Este navegador no deja guardar la llave (¿ventana privada?). Ábrela en una ventana normal."); return; }
  if (!K || !R) { if (P) leerCopia(); else pedirLlave(); return; }
  fetch("https://api.github.com/repos/" + R + "/contents/asistente/" + PAG + "/pagina.html", {
    cache: "no-cache", headers: { Authorization: "Bearer " + K, Accept: "application/vnd.github.raw", "X-GitHub-Api-Version": "2022-11-28" }
  }).then(function (r) {
    if (r.status === 401 || r.status === 403) { var e = new Error("La llave de este navegador no sirve o venció."); e.llave = true; throw e; }
    if (r.status === 404) throw new Error("Esta página todavía no está subida.");
    if (!r.ok) throw new Error("GitHub contestó " + r.status + ". Revisa la conexión y recarga.");
    return r.text();
  }).then(function (html) {
    document.open(); document.write(html); document.close();
  }).catch(function (e) {
    // La llave venció o GitHub no contesta: con la clave de lectura se abre igual, solo para leer.
    if (P && (e.llave || !e.message || e instanceof TypeError)) { leerCopia(); return; }
    aviso(e.message || "No pude traer la página. Revisa la conexión y recarga.");
  });
})();
