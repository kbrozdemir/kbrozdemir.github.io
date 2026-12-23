/* Giriş yapan kişinin tarayıcısında şifreli dosyaları anında çözer. site/ altındaki her istek buradan geçer. */
const KOK = new URL(self.registration.scope).pathname;
const SITE = KOK + "site/";
let bellek = null; // { anahtar, bitis, liste }

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

function anahtarOku() {
  return new Promise((tamam) => {
    const a = indexedDB.open("giris", 1);
    a.onupgradeneeded = () => a.result.createObjectStore("anahtar");
    a.onerror = () => tamam(null);
    a.onsuccess = () => {
      const i = a.result.transaction("anahtar").objectStore("anahtar").get("k");
      i.onsuccess = () => { tamam(i.result || null); a.result.close(); };
      i.onerror = () => tamam(null);
    };
  });
}
async function indirCoz(anahtar, ad, ayar) {
  const y = await fetch(KOK + "v/" + ad, ayar);
  if (!y.ok) throw new Error("indirilemedi");
  const v = new Uint8Array(await y.arrayBuffer());
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: v.subarray(0, 12) }, anahtar, v.subarray(12));
}
async function hazirla(yenile) {
  if (bellek && !yenile && bellek.bitis > Date.now()) return bellek;
  bellek = null;
  const k = await anahtarOku();
  if (!k || k.bitis < Date.now()) return null;
  const liste = JSON.parse(new TextDecoder().decode(await indirCoz(k.anahtar, "liste.bin", { cache: "no-cache" })));
  return (bellek = { ...k, liste });
}

async function yanitla(istek, url) {
  const sayfa = istek.mode === "navigate";
  let b = null;
  try { b = await hazirla(sayfa); } catch (h) {
    if (h.name !== "OperationError") return new Response("Bağlantı kurulamadı. Sayfayı yenileyin.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (!b) return sayfa ? Response.redirect(KOK, 302) : new Response(null, { status: 403 });

  let yol = decodeURIComponent(url.pathname.slice(SITE.length));
  if (yol === "" || yol.endsWith("/")) yol += "index.html";
  const d = b.liste[yol];
  if (!d) {
    if (b.liste[yol + "/index.html"]) return Response.redirect(url.pathname + "/", 302);
    return new Response("Bulunamadı", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const veri = await indirCoz(b.anahtar, d.ad);
  const baslik = { "Content-Type": d.tur, "Cache-Control": "no-store", "Accept-Ranges": "bytes" };
  const aralik = /^bytes=(\d+)-(\d*)$/.exec(istek.headers.get("range") || ""); // Safari ses dosyalarını parça parça ister
  if (aralik && +aralik[1] < veri.byteLength) {
    const ilk = +aralik[1], son = aralik[2] ? Math.min(+aralik[2], veri.byteLength - 1) : veri.byteLength - 1;
    return new Response(veri.slice(ilk, son + 1), { status: 206, headers: { ...baslik, "Content-Range": `bytes ${ilk}-${son}/${veri.byteLength}` } });
  }
  return new Response(veri, { headers: baslik });
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin === location.origin && e.request.method === "GET" && url.pathname.startsWith(SITE)) e.respondWith(yanitla(e.request, url));
});
