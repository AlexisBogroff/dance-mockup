// Passer un fichier d'un outil des coachs à l'autre, sans rien envoyer (OPT-1645, Alexis le 05/12) : Analyse POV dépose
// l'enregistrement brut du coach et son journal, Montage les reprend. Les outils sont sur la même origine
// (alexisbogroff.github.io), donc ils partagent la base IndexedDB du navigateur : le fichier reste sur l'appareil.
// Un nouvel outil qui veut recevoir le travail d'un autre lit ici, au lieu de redemander le fichier au coach.

const BASE = 'eoki-tools', TABLE = 'passage';

function ouvrir() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
function faire(mode, action) {
  return ouvrir().then(db => new Promise((ok, ko) => {
    const tx = db.transaction(TABLE, mode), req = action(tx.objectStore(TABLE));
    tx.oncomplete = () => { db.close(); ok(req.result); };
    tx.onerror = tx.onabort = () => { db.close(); ko(tx.error); };
  }));
}

/** Dépose `valeur` (fichier, journal…) sous `cle`, pour l'outil suivant. */
export function deposer(cle, valeur) { return faire('readwrite', t => t.put({ ...valeur, depose: Date.now() }, cle)); }

/** Reprend ce qui a été déposé sous `cle` (ou null). Ce qui a plus de `ageMax` ms est ignoré. Le dépôt reste en place :
 *  recharger la page le retrouve ; le suivant l'écrase. */
export async function reprendre(cle, ageMax = 24 * 3600e3) {
  try {
    const v = await faire('readonly', t => t.get(cle));
    return v && Date.now() - v.depose < ageMax ? v : null;
  } catch (e) { return null; }
}

/** Retire ce qui est déposé sous `cle` (une fin d'enregistrement terminée, par exemple). */
export function effacer(cle) { return faire('readwrite', t => t.delete(cle)).catch(() => {}); }
