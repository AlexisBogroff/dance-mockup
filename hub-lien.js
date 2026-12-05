// Le bouton « Eoki Tools » sous le viewer iPhone (OPT-1632, Alexis le 05/12 : « un micro widget
// juste en dessous du viewer d'iphone qui soit un bouton pour accéder à mon hub »).
// Commun à tous les viewers : <script src="hub-lien.js" data-hub="https://hub.eoki.app/"></script> après le script
// qui place #stage. Le hub est privé (https://hub.eoki.app/, Tailscale) depuis le 05/12 (OPT-1635) : plus de copie ici.
// Le viewer laisse HUB_PLACE px libres sous l'iPhone (voir fit()).
// Sur le téléphone, l'écran prend tout : pas de bouton.
(() => {
  const me = document.currentScript;
  const stage = document.getElementById("stage");
  if (!stage || !document.body.classList.contains("desk")) return;
  const css = document.createElement("style");
  css.textContent = `#hub-lien { position: fixed; z-index: 5; transform: translateX(-50%); display: flex; align-items: center; gap: 7px;
    padding: 7px 14px 7px 11px; border-radius: 999px; background: rgba(255,255,255,.07); color: #D4D4DC; text-decoration: none;
    font: 600 12.5px -apple-system, system-ui, sans-serif; letter-spacing: -.01em; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12);
    -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px); transition: background .15s, color .15s; }
  #hub-lien:hover { background: rgba(255,255,255,.14); color: #fff; }
  #hub-lien i { width: 7px; height: 7px; border-radius: 50%; background: #FF8008; box-shadow: 0 0 8px #FF8008; }
  #hub-lien span { color: #63636E; font-weight: 500; }`;
  document.head.appendChild(css);
  const a = document.createElement("a");
  a.id = "hub-lien"; a.href = me?.dataset.hub || "https://hub.eoki.app/"; a.title = "Ouvrir le hub Eoki Tools";
  a.innerHTML = "<i></i>Eoki Tools <span>→ le hub</span>";
  document.body.appendChild(a);
  const place = () => {
    const r = stage.getBoundingClientRect();
    a.style.left = r.left + r.width / 2 + "px";
    a.style.top = r.bottom + 22 + "px"; // 22 px : sous le cadre de l'iPhone (10 px de bord, puis l'air)
  };
  addEventListener("resize", place); place();
})();
