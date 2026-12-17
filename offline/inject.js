/* ---------- Offline-Version: Kennzeichnung, Abgleich, Service Worker ---------- */
/* Wird von build.py in den App-Block eingesetzt und sieht deshalb $, P, prog, save, normProg, mergeProg, ALL usw. */
(()=>{
  const STAND="__STAND__";
  const badge=document.createElement("span");badge.className="offbadge";badge.textContent="Offline-Version · Stand "+STAND;
  $("#homeh").after(badge);
  const box=document.createElement("section");box.id="offbox";box.setAttribute("aria-label","Offline-Version");
  box.innerHTML=`<div class="offhead"><b>Offline-Version</b><span class="note" id="swstat">Offline-Speicher wird vorbereitet …</span></div>
   <p class="note">Zum Abgleich mit dem Online-Dashboard oder einem anderen Gerät: hier „Fortschritt kopieren“, dort „Fortschritt einfügen“. Beide Stände werden zusammengeführt, nichts wird überschrieben.</p>
   <div class="btns"><button type="button" class="b" id="pxcopy">Fortschritt kopieren</button><button type="button" class="b" id="pxpaste">Fortschritt einfügen</button><button type="button" class="b" id="pxlock">Auf diesem Gerät sperren</button></div>
   <div id="pxarea" hidden><textarea id="pxtext" rows="5" spellcheck="false" autocomplete="off" aria-label="Fortschritt als Text"></textarea>
   <div class="btns"><button type="button" class="b p" id="pxapply" hidden>Übernehmen</button><button type="button" class="b" id="pxclose">Schließen</button></div></div>
   <p class="note" id="pxmsg" role="status"></p>`;
  $("#syncnote").after(box);
  const msg=t=>{$("#pxmsg").textContent=t};
  const area=(mode,val)=>{$("#pxarea").hidden=false;const t=$("#pxtext");t.value=val||"";t.readOnly=mode==="copy";$("#pxapply").hidden=mode==="copy";
    t.placeholder=mode==="copy"?"":"Kopierten Fortschritt hier einfügen …";t.focus();if(mode==="copy")t.select()};

  /* Export: {v:1, t, p:{<k>: normProg(prog(k))}} – dasselbe Format wie im Online-Dashboard */
  function exportJSON(){const p={};ALL.forEach(m=>{if(!P[m.k]&&!lsGet(m.k))return;p[m.k]=normProg(prog(m.k))});return {json:JSON.stringify({v:1,t:Date.now(),p}),n:Object.keys(p).length}}
  $("#pxcopy").onclick=async()=>{const {json,n}=exportJSON();
    if(!n){msg("Noch kein Fortschritt gespeichert – nichts zu kopieren.");return}
    try{await navigator.clipboard.writeText(json);$("#pxarea").hidden=true;msg("✓ Fortschritt von "+n+" Modul"+(n===1?"":"en")+" in die Zwischenablage kopiert.")}
    catch(e){area("copy",json);msg("Automatisches Kopieren ging nicht – Text ist markiert, bitte selbst kopieren.")}};
  $("#pxpaste").onclick=()=>{area("paste","");msg("")};
  $("#pxclose").onclick=()=>{$("#pxarea").hidden=true;msg("")};
  $("#pxapply").onclick=()=>{let d;try{d=JSON.parse($("#pxtext").value.trim())}catch(e){msg("Das ist kein gültiger Fortschritt (kein JSON).");return}
    if(!d||d.v!==1||!d.p||typeof d.p!=="object"){msg("Das ist kein gültiger Fortschritt (Format v1 erwartet).");return}
    let n=0;Object.keys(d.p).forEach(k=>{if(!ALL.some(m=>m.k===k)||!d.p[k]||typeof d.p[k]!=="object")return;P[k]=mergeProg(prog(k),d.p[k]);save(k);n++});
    $("#pxarea").hidden=true;msg(n?"✓ Fortschritt von "+n+" Modul"+(n===1?"":"en")+" übernommen und zusammengeführt.":"Keine passenden Module im eingefügten Text.");
    if(cur){renderHead();show(tab)}else renderHome()};

  /* Sperren: Schlüssel auf diesem Gerät löschen (Fortschritt bleibt erhalten) */
  $("#pxlock").onclick=()=>{if(!confirm("App auf diesem Gerät sperren? Danach ist das Passwort wieder nötig. Dein Fortschritt bleibt gespeichert."))return;
    const r=indexedDB.open("ud-keys",1);r.onupgradeneeded=()=>r.result.createObjectStore("k");
    r.onsuccess=()=>{const t=r.result.transaction("k","readwrite");t.objectStore("k").delete("keys");t.oncomplete=()=>location.replace("./")}};

  /* Startstand (Fortschritt aus dem Online-Dashboard) einmalig je Gerät übernehmen */
  fetch("data/seed.json").then(r=>r.ok?r.json():null).then(d=>{if(!d||d.v!==1||!d.p)return;const key="ud-seed-"+d.t;
    try{if(localStorage.getItem(key))return}catch(e){return}
    Object.keys(d.p).forEach(k=>{if(ALL.some(m=>m.k===k)){P[k]=mergeProg(prog(k),d.p[k]);save(k)}});
    try{localStorage.setItem(key,"1")}catch(e){}
    if(cur){renderHead();show(tab)}else renderHome()}).catch(()=>{});

  /* Service Worker: Offline-Speicher und Hinweis auf neue Versionen */
  const st=t=>{const e=$("#swstat");if(e)e.textContent=t};
  if(!("serviceWorker" in navigator)||location.protocol==="file:"){st("Offline-Speicher ist in diesem Browser nicht verfügbar.");return}
  let wantReload=false;
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(wantReload){wantReload=false;location.reload()}});
  const toast=w=>{let t=$("#swtoast");if(!t){t=document.createElement("div");t.id="swtoast";t.setAttribute("role","status");
      t.innerHTML='<span>Neue Version verfügbar</span><button type="button" class="b p">Neu laden</button>';document.body.append(t)}
    t.querySelector("button").onclick=()=>{wantReload=true;t.querySelector("span").textContent="Wird geladen …";w.postMessage({type:"SKIP_WAITING"})}};
  navigator.serviceWorker.register("sw.js").then(reg=>{
    if(reg.waiting&&navigator.serviceWorker.controller)toast(reg.waiting);
    reg.addEventListener("updatefound",()=>{const w=reg.installing;if(!w)return;
      w.addEventListener("statechange",()=>{if(w.state==="installed"&&navigator.serviceWorker.controller)toast(w);if(w.state==="redundant"&&!navigator.serviceWorker.controller)st("Offline-Speicher konnte nicht angelegt werden – Seite bitte mit Internet neu laden.")})});
    navigator.serviceWorker.ready.then(()=>st("✓ Offline bereit – funktioniert jetzt auch ohne Internet."));
    const upd=()=>reg.update().catch(()=>{});
    setInterval(upd,30*60*1000);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")upd()});
  }).catch(()=>st("Offline-Speicher konnte nicht eingerichtet werden."));
})();
