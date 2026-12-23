/* Şifreden anahtar üretir ve dosya listesini açmayı dener. Şifre hiçbir yere gönderilmez ve saklanmaz. */
const SURE = 12 * 60 * 60 * 1000; // giriş bu tarayıcıda 12 saat geçerli
const $ = (id) => document.getElementById(id);

function depo(mod, is) {
  return new Promise((tamam, hata) => {
    const a = indexedDB.open("giris", 1);
    a.onupgradeneeded = () => a.result.createObjectStore("anahtar");
    a.onerror = () => hata(a.error);
    a.onsuccess = () => {
      const i = is(a.result.transaction("anahtar", mod).objectStore("anahtar"));
      i.onsuccess = () => { tamam(i.result); a.result.close(); };
      i.onerror = () => hata(i.error);
    };
  });
}
const indir = async (yol) => {
  const y = await fetch(yol, { cache: "no-cache" });
  if (!y.ok) throw new Error("indirilemedi");
  return new Uint8Array(await y.arrayBuffer());
};
const coz = (anahtar, veri) =>
  crypto.subtle.decrypt({ name: "AES-GCM", iv: veri.subarray(0, 12) }, anahtar, veri.subarray(12));

async function siteyeGec() {
  try { await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }); }
  catch { throw Object.assign(new Error(), { name: "Desteklenmiyor" }); }
  await navigator.serviceWorker.ready;
  location.replace("site/" + location.hash);
}

async function basla() {
  if (!("serviceWorker" in navigator) || !crypto.subtle) {
    $("mesaj").textContent = "Bu tarayıcı veya gizli pencere desteklenmiyor. Normal bir pencerede deneyin.";
    $("gir").disabled = true;
    return;
  }
  if (location.search === "?cikis") {
    await depo("readwrite", (d) => d.delete("k"));
    history.replaceState(null, "", "./");
    $("mesaj").textContent = "Çıkış yapıldı.";
    return;
  }
  const k = await depo("readonly", (d) => d.get("k"));
  if (!k || k.bitis < Date.now()) return;
  try { await coz(k.anahtar, await indir("v/liste.bin")); } catch { return; } // şifre değişmiş olabilir
  await siteyeGec();
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("gir").disabled = true;
  $("gir").textContent = "Açılıyor…";
  $("mesaj").textContent = "";
  try {
    const [tuz, liste] = await Promise.all([indir("v/tuz.bin"), indir("v/liste.bin")]);
    const ham = await crypto.subtle.importKey("raw", new TextEncoder().encode($("parola").value.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    const anahtar = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: tuz, iterations: 600000 }, ham, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    await coz(anahtar, liste);
    await depo("readwrite", (d) => d.put({ anahtar, bitis: Date.now() + SURE }, "k"));
    await siteyeGec();
  } catch (h) {
    $("mesaj").textContent = h.name === "OperationError" ? "Şifre yanlış. Tekrar deneyin."
      : h.name === "Desteklenmiyor" ? "Şifre doğru ama bu tarayıcı siteyi açamıyor. Chrome, Edge, Firefox veya Safari ile normal bir pencerede deneyin."
      : "Site açılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.";
    $("gir").disabled = false;
    $("gir").textContent = "Giriş yap";
    $("parola").select();
  }
});
basla().catch(() => {});
