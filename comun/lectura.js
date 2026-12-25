/* Lectura sin llave (24 dic 2026). Cuando el navegador no tiene la llave de GitHub, o la llave venció, las páginas se
   leen de una copia cifrada que está junto al cascarón (AES-GCM 256, llave sacada de la clave de lectura con
   PBKDF2-SHA256). La clave llega una vez en el enlace (#p=...), se guarda en este navegador (localStorage asistente_p)
   y se quita de la barra. Nunca sale del teléfono: va en el fragmento del enlace, que el navegador no manda a ningún
   servidor, y aquí no se escribe en la consola. Las copias las rehace herramientas/lectura_github.py cada hora.
   Formato de cada .bin: "AL" 00 01 | vueltas (4 bytes) | hora de la copia (4 bytes, segundos) | sal (16) | nonce (12) | cifrado. */
(function () {
  "use strict";
  if (window.Lectura) return;
  var NOMBRE = "asistente_p";
  var LS = null, SS = null, enMemoria = "";
  try { LS = window.localStorage; LS.getItem("x"); } catch (_) { LS = null; }
  try { SS = window.sessionStorage; SS.getItem("x"); } catch (_) { SS = null; }

  function guardar(p) {
    p = String(p || "").trim();
    if (!p) return;
    enMemoria = p;
    try { if (LS) LS.setItem(NOMBRE, p); } catch (_) {}
    try { if (SS) SS.setItem(NOMBRE, p); } catch (_) {}
  }
  function clave() {
    if (enMemoria) return enMemoria;
    try { return (LS && LS.getItem(NOMBRE)) || (SS && SS.getItem(NOMBRE)) || ""; } catch (_) { return ""; }
  }
  // Si el enlace trae la clave (#p=...), se guarda y se quita de la barra (lo demás del # se deja).
  function tomarDelEnlace() {
    var h = location.hash.slice(1);
    if (!/(^|&|;)p=/.test(h)) return;
    var q = new URLSearchParams(h.replace(/&amp;/g, "&"));
    guardar(q.get("p"));
    q.delete("p");
    var resto = q.toString();
    try { history.replaceState(null, "", location.pathname + location.search + (resto ? "#" + resto : "")); } catch (_) {}
  }
  tomarDelEnlace();

  function falla(code) { var e = new Error(code); e.code = code; return e; }
  var llaves = {}, horaCopia = 0;
  function hex(u) { var s = ""; for (var i = 0; i < u.length; i++) s += (u[i] < 16 ? "0" : "") + u[i].toString(16); return s; }
  function llave(sal, vueltas) {
    var p = clave();
    if (!p) return Promise.reject(falla("sin_clave"));
    var id = hex(sal) + ":" + vueltas + ":" + p;
    if (!llaves[id]) {
      llaves[id] = crypto.subtle.importKey("raw", new TextEncoder().encode(p), "PBKDF2", false, ["deriveKey"])
        .then(function (base) {
          return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: vueltas }, base,
            { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
        });
      llaves[id].catch(function () { delete llaves[id]; });
    }
    return llaves[id];
  }
  function abrirBytes(buf) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.reject(falla("navegador"));
    var u = new Uint8Array(buf);
    if (u.length < 56 || u[0] !== 0x41 || u[1] !== 0x4c || u[2] !== 0 || u[3] !== 1) return Promise.reject(falla("formato"));
    var dv = new DataView(buf), vueltas = dv.getUint32(4), hora = dv.getUint32(8);
    var sal = u.slice(12, 28), nonce = u.slice(28, 40), datos = u.slice(40);
    return llave(sal, vueltas).then(function (k) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, k, datos).then(function (plano) {
        if (hora > horaCopia) horaCopia = hora;
        return plano;
      }, function () { throw falla("clave"); });
    });
  }
  // Baja una copia cifrada (ruta relativa a la página) y la devuelve descifrada (ArrayBuffer).
  function abrir(url) {
    if (!clave()) return Promise.reject(falla("sin_clave"));
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (r.status === 404) throw falla("falta");
      if (!r.ok) throw falla("red");
      return r.arrayBuffer();
    }, function () { throw falla("red"); }).then(abrirBytes);
  }
  function texto(url) { return abrir(url).then(function (b) { return new TextDecoder("utf-8").decode(b); }); }
  function json(url) { return texto(url).then(function (t) { return JSON.parse(t); }); }
  // Los archivos del plan y del dinero: lectura/<24 letras del sha-256 de su ruta en el repo privado>.bin
  function nombre(ruta) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(ruta)).then(function (d) { return hex(new Uint8Array(d)).slice(0, 24); });
  }
  function privado(ruta, base) {
    if (!window.crypto || !crypto.subtle) return Promise.reject(falla("navegador"));
    return nombre(ruta).then(function (n) { return abrir((base || "") + "lectura/" + n + ".bin"); });
  }
  function privadoTexto(ruta, base) { return privado(ruta, base).then(function (b) { return new TextDecoder("utf-8").decode(b); }); }

  var MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  function hora() {
    if (!horaCopia) return "";
    var d = new Date(horaCopia * 1000), h = d.getHours();
    return d.getDate() + " " + MESES[d.getMonth()] + ", " + ((h % 12) || 12) + ":" + String(d.getMinutes()).padStart(2, "0") + " " + (h < 12 ? "am" : "pm");
  }
  function mensaje(e) {
    var c = e && e.code;
    if (c === "clave") return "La clave de lectura de este teléfono no sirve. Abre otra vez el enlace completo que te mandaron.";
    if (c === "sin_clave") return "Este teléfono no tiene la clave de lectura. Abre el enlace completo que te mandaron.";
    if (c === "falta") return "Esta página todavía no tiene copia para leer en el teléfono.";
    if (c === "navegador") return "Este navegador no puede abrir la copia. Ábrela en Chrome o Safari.";
    if (c === "formato") return "La copia de esta página está dañada. Se rehace sola en menos de una hora.";
    return "No pude bajar la página. Revisa la conexión y recarga.";
  }

  // Aviso corto abajo de la pantalla (desaparece solo). Se coloca sobre lo que de verdad se ve (visualViewport): en las
  // páginas que se salen de lado (p. ej. el plan), "bottom" del CSS queda más abajo de la pantalla.
  var caja = null, reloj = null, oyendo = false;
  function colocar() {
    var vv = window.visualViewport;
    if (!caja || caja.hidden || !vv) return;
    var w = Math.min(vv.width - 24, 520);
    caja.style.right = "auto"; caja.style.bottom = "auto"; caja.style.margin = "0";
    caja.style.width = Math.round(w) + "px";
    caja.style.left = Math.round(vv.offsetLeft + (vv.width - w) / 2) + "px";
    caja.style.top = Math.round(vv.offsetTop + vv.height - caja.offsetHeight - 20) + "px";
  }
  function aviso(t, ms) {
    var d = document;
    if (!d.body) return;
    if (!caja || !d.body.contains(caja)) {
      caja = d.createElement("div");
      caja.setAttribute("role", "status");
      caja.setAttribute("aria-live", "polite");
      caja.style.cssText = "position:fixed;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:520px;margin:0 auto;" +
        "z-index:2147483647;box-sizing:border-box;padding:12px 16px;border-radius:12px;background:#1d2421;color:#fff;font:600 15px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;" +
        "box-shadow:0 4px 16px rgba(0,0,0,.3);text-align:center;transition:opacity .2s;pointer-events:none";
      d.body.appendChild(caja);
    }
    caja.textContent = t;
    caja.style.opacity = "1";
    caja.hidden = false;
    colocar();
    if (!oyendo && window.visualViewport) {
      oyendo = true;
      visualViewport.addEventListener("resize", colocar);
      visualViewport.addEventListener("scroll", colocar);
    }
    clearTimeout(reloj);
    reloj = setTimeout(function () { if (caja) { caja.style.opacity = "0"; setTimeout(function () { if (caja && caja.style.opacity === "0") caja.hidden = true; }, 250); } }, ms || 4000);
  }
  var SOLO = "Solo lectura en este teléfono: lo que marques no se guarda.";
  function soloLectura() { aviso(SOLO, 4000); }

  window.Lectura = { guardar: guardar, clave: clave, tomarDelEnlace: tomarDelEnlace, abrir: abrir, texto: texto, json: json,
    privado: privado, privadoTexto: privadoTexto, hora: hora, mensaje: mensaje, aviso: aviso, soloLectura: soloLectura, SOLO: SOLO };
})();
