"""Ajoute des vidéos à la banque d'Absurde (videos.json) depuis des lignes « sujet | ce qu'il fait | url_page | url_mp4 [| famille] »
Seulement des animaux qui essaient de faire quelque chose (sauter, attraper, grimper, ouvrir) : Alexis, 08/12, OPT-1724,
« une voiture qui drifte, c'est trop tiré par les cheveux ». Une autre famille que « animal » est refusée.
Chaque fichier est vérifié (réponse 200, vidéo, accès depuis une autre page) avant d'entrer. Usage :
python3 -I ajouter-videos.py lignes.txt"""
import json, re, sys, urllib.request, pathlib
ici = pathlib.Path(__file__).resolve().parent
chemin = ici / 'videos.json'
banque = json.loads(chemin.read_text()) if chemin.exists() else {"_lisez_moi": "", "videos": []}
banque["_lisez_moi"] = ("Banque des vidéos d'Absurde (OPT-1700). Uniquement des banques libres de droits qui permettent l'usage "
    "commercial (Pexels, Pixabay) : un animal qui essaie de faire quelque chose (sauter, attraper, grimper), aucune personne reconnaissable, rien qui situe Alexis. Ajout : ajouter-videos.py. "
    "Une vidéo marquée « faite » sur l'appareil ne revient plus.")
deja = {v["id"] for v in banque["videos"]}
for ligne in open(sys.argv[1], encoding='utf-8'):
    morceaux = [m.strip() for m in ligne.split('|')]
    if len(morceaux) not in (4, 5) or not morceaux[3].startswith('https://'): continue
    animal, quoi, page, mp4 = morceaux[:4]
    famille = (morceaux[4] if len(morceaux) == 5 else 'animal').lower()
    m = re.search(r'-(\d+)/?$', page); vid = 'pexels-' + m.group(1) if m else mp4.rsplit('/', 1)[-1]
    if famille != 'animal': print('refusée (pas un animal)', vid); continue
    if vid in deja: continue
    req = urllib.request.Request(mp4, method='HEAD', headers={'Origin': 'https://alexisbogroff.github.io', 'User-Agent': 'Mozilla/5.0'})
    try:
        r = urllib.request.urlopen(req, timeout=20)
        ok = r.status == 200 and 'video' in r.headers.get('content-type', '') and r.headers.get('access-control-allow-origin') == '*'
        taille = int(r.headers.get('content-length') or 0) // 1_000_000
    except Exception as e:
        ok, taille = False, 0
    if not ok:
        print('écartée', vid, mp4); continue
    banque["videos"].append({"id": vid, "famille": famille, "animal": animal, "quoi": quoi, "page": page, "mp4": mp4, "mo": taille})
    deja.add(vid); print('ajoutée', vid, animal, taille, 'Mo')
chemin.write_text(json.dumps(banque, ensure_ascii=False, indent=1) + '\n')
print(len(banque["videos"]), 'vidéos dans la banque')
