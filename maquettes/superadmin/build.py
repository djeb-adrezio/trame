"""Assemble un écran de la console Super Admin à partir de bodies/<Nom>.html.

En-tête attendu dans le fragment :
<!--META {"title": "...", "active": "revenus", "crumb": "Revenus & facturation", "h": 1320, "state": {}} -->
Bloc optionnel (corps d'une fonction qui renvoie un objet, `this` = le composant) :
<!--JS
return { ... };
JS-->
Usage : python build.py Revenus
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).parent
CSS = "/_blob/cf1747ba4c807999e8b962e79b26b281"

SIDEBAR = """  <aside class="side">
    <div class="row g10" style="padding: 4px 8px 14px">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#FFFFFF"></rect><path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke="#0A0A0B" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="23.7" cy="23" r="2.1" fill="#7C3AED"></circle></svg>
      <span class="logo-word">trame</span><span class="logo-tag">Console</span>
    </div>
    <nav class="col g2" aria-label="Navigation console">
      <sc-for list="{{ nav }}" as="n" hint-placeholder-count="16">
        <sc-if value="{{ n.sec }}" hint-placeholder-val="{{ false }}"><div class="nav-sec">{{ n.label }}</div></sc-if>
        <sc-if value="{{ n.link }}" hint-placeholder-val="{{ true }}"><a class="{{ n.cls }}" href="{{ n.href }}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="{{ n.d }}"></path></svg><span>{{ n.label }}</span><span class="count">{{ n.count }}</span></a></sc-if>
      </sc-for>
    </nav>
    <div class="grow"></div>
    <div class="card card-tight" style="gap: 10px">
      <div class="row between"><span class="small strong">Environnement</span><span class="badge badge-outline"><span class="dot dot-ink"></span>Production</span></div>
      <div class="row g10"><span class="avatar avatar-ink">SA</span><div class="col grow" style="min-width: 0"><span class="small strong truncate">Super admin</span><span class="xs faint truncate">admin@trame.re</span></div><a class="btn btn-icon btn-sm btn-ghost" href="Connexion.dc.html" aria-label="Se déconnecter"><svg class="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"></path></svg></a></div>
    </div>
  </aside>
"""

TOPBAR = """    <header class="topbar">
      <div class="row g6 small"><span class="faint">Console</span><svg class="i i-sm faint" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"></path></svg>__CRUMB__</div>
      <div class="grow"></div>
      <div class="input-wrap" style="width: 320px; max-width: 100%"><svg class="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"></path></svg><input class="input" aria-label="Recherche globale" placeholder="Espace, licence, utilisateur, facture…"><span class="kbd" style="position: absolute; right: 8px">Ctrl K</span></div>
      <button class="btn btn-icon btn-ghost" aria-label="Notifications"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"></path></svg></button>
      <a class="btn btn-primary btn-sm" href="NouvelEspace.dc.html"><svg class="i i-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>Nouvel espace</a>
    </header>
"""

NAV_JS = """    const NAV = [
      ['s','Pilotage'],
      ['overview','Vue d’ensemble','VueEnsemble.dc.html','M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',''],
      ['revenus','Revenus & facturation','Revenus.dc.html','M4 10h12M4 14h9M19 6a7.7 8 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2',''],
      ['trafic','Trafic & activité','Trafic.dc.html','M22 12h-4l-3 9L9 3l-3 9H2',''],
      ['s','Clients'],
      ['espaces','Espaces','Espaces.dc.html','M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4','48'],
      ['licences','Licences','Licences.dc.html','M10.6 13.4a4.5 4.5 0 1 1-6.4 6.4 4.5 4.5 0 0 1 6.4-6.4zM10.6 13.4 21 3M17 7l3 3M15 9l2 2','61'],
      ['auto','Automatisations','Automatisations.dc.html','M13 2 4 14h7l-1 8 9-12h-7z',''],
      ['s','Plateforme'],
      ['ia','Boost IA','IA.dc.html','M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3M6 5h12v14H6zM10 9h4v6h-4z',''],
      ['sante','Santé & infrastructure','Sante.dc.html','M3 4h18v6H3zM3 14h18v6H3zM7 7h.01M7 17h.01',''],
      ['support','Support','Support.dc.html','M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.4A8.5 8.5 0 1 1 21 12z','7'],
      ['securite','Sécurité & RGPD','Securite.dc.html','M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',''],
      ['s','Produit'],
      ['offres','Offres & modules','Offres.dc.html','M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',''],
      ['comms','Communication','Communication.dc.html','M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 8a5 5 0 0 1 0 8','']
    ];
    const nav = NAV.map(n => n[0] === 's'
      ? { sec: true, link: false, label: n[1] }
      : { sec: false, link: true, label: n[1], href: n[2], d: n[3], count: n[4], cls: n[0] === ACTIVE ? 'nav-item on' : 'nav-item' });
"""

TEMPLATE = """<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>__TITLE__</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="__CSS__">
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=Space+Grotesk:wght@500;600;700&amp;family=JetBrains+Mono:wght@400;500&amp;display=swap" rel="stylesheet">
<style>body{margin:0}</style>
</helmet>
<div class="t-root theme-dark shell">
__SIDEBAR__  <div class="main">
__TOPBAR__    <div class="content">
__BODY__
    </div>
  </div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1440,"height":__H__}}'>
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = __STATE__;
  }
  renderVals() {
    const ACTIVE = '__ACTIVE__';
__NAV__    const extra = (() => {
__JS__
    })();
    return Object.assign({ nav }, extra);
  }
}
</script>
</body>
</html>
"""


def build(name: str) -> pathlib.Path:
    src = (ROOT / "bodies" / f"{name}.html").read_text(encoding="utf-8")
    meta = json.loads(re.search(r"<!--META (.*?) -->", src, re.S).group(1))
    js_m = re.search(r"<!--JS\n(.*?)\nJS-->", src, re.S)
    js = js_m.group(1) if js_m else "return {};"
    body = re.sub(r"<!--META .*? -->\n?", "", src, flags=re.S)
    body = re.sub(r"<!--JS\n.*?\nJS-->\n?", "", body, flags=re.S).rstrip()
    crumbs = meta["crumb"] if isinstance(meta["crumb"], list) else [meta["crumb"]]
    sep = '<svg class="i i-sm faint" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"></path></svg>'
    crumb_html = sep.join(
        (f'<span class="strong">{c}</span>' if i == len(crumbs) - 1 else f'<span class="faint">{c}</span>')
        for i, c in enumerate(crumbs)
    )
    out = (TEMPLATE
           .replace("__TITLE__", meta["title"])
           .replace("__CSS__", CSS)
           .replace("__SIDEBAR__", SIDEBAR)
           .replace("__TOPBAR__", TOPBAR.replace("__CRUMB__", crumb_html))
           .replace("__H__", str(meta["h"]))
           .replace("__STATE__", json.dumps(meta.get("state", {}), ensure_ascii=False))
           .replace("__ACTIVE__", meta["active"])
           .replace("__NAV__", NAV_JS)
           .replace("__JS__", "\n".join("      " + l for l in js.splitlines()))
           .replace("__BODY__", body))
    dest = ROOT / "project" / f"{name}.dc.html"
    dest.write_text(out, encoding="utf-8")
    return dest


if __name__ == "__main__":
    for n in sys.argv[1:]:
        print(build(n))
