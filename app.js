"use strict";

const POSTES = { G: "Gardiens", D: "Défenseurs", M: "Milieux", A: "Attaquants" };
const POSTE_ORDRE = ["G", "D", "M", "A"];
const MIN_POSTES = { G: 2, D: 6, M: 6, A: 4 };
const contenu = document.getElementById("contenu");
const statutPill = document.getElementById("statut-pill");
let L = null;

// État interactif côté client
const filtreMsg = { manager: 0, etape: "", negoStatut: "toutes", negoMgr: 0, dmMgr: 0 };
const filtreMercato = { tour: 0, poste: "", manager: 0 };
let tourCoulisses = null; // null = dernier tour, 0 = échanges d'après mercato
let jourSelectionne = null; // null = journée active, 0 = toutes
let campActif = 0; // 0 = domicile, 1 = extérieur (mobile sur page match)

// État du Replay Mercato animé
const replay = {
  mode: "forts", // "forts" | "complet"
  vitesse: 1,    // 1 | 2 | 3
  pos: 0,        // index dans la liste filtrée (forts ou complet)
  lecture: false,
  timer: null,
  tous: [],      // tous les événements chronologiques
  forts: [],     // indices dans `tous` pour le mode Temps forts
};

// ---------- petits outils ----------
const t = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (options, d) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...options }).format(new Date(d));
const leJour = (d) => fmt({ weekday: "long", day: "numeric", month: "long" }, d).replace(" 1 ", " 1er ");
const heure = (d) => {
  const [h, m] = fmt({ hour: "2-digit", minute: "2-digit" }, d).split(":");
  return `${+h}\u00a0h${m === "00" ? "" : `\u00a0${m}`}`;
};
const periode = (a, b) => {
  const jour = (d) => fmt({ day: "numeric" }, d).replace(/^1$/, "1er"), mois = (d) => fmt({ month: "long" }, d);
  return leJour(a) === leJour(b) ? `le ${leJour(a)}` : `du ${jour(a)}${mois(a) === mois(b) ? "" : ` ${mois(a)}`} au ${jour(b)} ${mois(b)}`;
};
// À la seconde près : deux managers répondent parfois dans la même minute.
const hms = (d) => fmt({ hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }, d);
const hm = (d) => fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, d);
const duree = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`);
const nombre = (x) => String(x).replace(".", ",");
const signe = (n) => (n > 0 ? `+${n}` : `${n}`);
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const passe = (d) => new Date(d) < new Date();

const equipe = (n) => L.equipes.find((e) => e.n === n);
const noms = (texte) => texte.replace(/Manager (\d)/g, (_, n) => equipe(+n).nom);
const infoJoueur = (j) => (j === null || j === undefined ? null : L.joueurs[j] || null);
const joueur = (j) => (j === null ? "Rotaldo" : infoJoueur(j)?.[0] || `Joueur ${j}`);
// Les noms que tout le monde utilise, quand ce n'est pas le nom de famille.
const USUEL = { "Alisson Becker": "Alisson", "Gabriel Magalhães": "Gabriel", "Jan Paul van Hecke": "van Hecke", "João Pedro": "João Pedro" };
const court = (j) => {
  if (j === null) return "Rotaldo";
  const nom = joueur(j);
  return USUEL[nom] || nom.split(" ").slice(1).join(" ") || nom;
};
// Un nom composé se coupe à son espace ou à son trait d'union, jamais au milieu d'un mot.
const nomTerrain = (j) => {
  if (j === null) return `<span class="terrain__nom terrain__rotaldo">Rotaldo</span>`;
  const c = court(j);
  return `<span class="terrain__nom${/[- ]/.test(c) ? " compose" : ""}">${t(c)}</span>`;
};

const heureMise = (tour, n) => L.mercato.coulisses.find((c) => c.tour === tour)?.mises[n]?.h;
const quandTexte = (d) => [d.h && `à ${hms(d.h)}`, d.d && `environ ${duree(d.d)} de réflexion`,
  d.secours ? "refusée deux fois, le programme a choisi" : d.essais > 1 ? "corrigée une fois" : "valable du premier coup"].filter(Boolean).join(" · ");
const posteTag = (p) => `<span class="poste-tag poste-tag--${p}" title="${t(POSTES[p] || p)}">${t(p)}</span>`;
const citation = (texte, sinon = "le programme a choisi à sa place") => (texte ? `<blockquote class="conf-presse">${t(texte)}</blockquote>` : `<p class="discret">Réponse non valable : ${sinon}.</p>`);

// Écusson / maillot stylisé de chaque manager
function ecusson(n, taille = "") {
  return `<span class="ecusson kit--${n} kit-bg${taille ? ` ecusson--${taille}` : ""}" aria-hidden="true">
    <svg viewBox="0 0 40 40"><path class="kit-fill" d="M4 6h32v17c0 8-7 13-16 15C11 36 4 31 4 23z"/><path class="kit-acc" opacity=".28" d="M20 6h16v17c0 8-7 13-16 15z"/></svg>
    <span class="ecusson__num">${n}</span>
  </span>`;
}

// Maillot SVG sur le terrain MPG
function maillotTerrain(n, poste, isRot) {
  if (isRot) {
    return `<svg class="maillot-svg" viewBox="0 0 48 44" aria-hidden="true">
      <path d="M14 5 5 11l4 9 6-3v22h18V17l6 3 4-9-9-6c-2 3.5-5 5-10 5s-8-1.5-10-5z" fill="#334155" stroke="#fca5a5" stroke-width="2" stroke-dasharray="4 3"/>
    </svg>`;
  }
  if (poste === "G") {
    return `<svg class="maillot-svg" viewBox="0 0 48 44" aria-hidden="true">
      <path d="M14 5 5 11l4 9 6-3v22h18V17l6 3 4-9-9-6c-2 3.5-5 5-10 5s-8-1.5-10-5z" fill="#facc15" stroke="#111c2d" stroke-width="1.6"/>
      <path d="M14 5c2 3.5 5 5 10 5s8-1.5 10-5" fill="none" stroke="#111c2d" stroke-width="2"/>
    </svg>`;
  }
  return `<svg class="maillot-svg kit--${n}" viewBox="0 0 48 44" aria-hidden="true">
    <path class="kit-fill" d="M14 5 5 11l4 9 6-3v22h18V17l6 3 4-9-9-6c-2 3.5-5 5-10 5s-8-1.5-10-5z" stroke="#ffffff" stroke-opacity=".85" stroke-width="1.5"/>
    <path class="kit-acc" opacity=".32" d="M21 10h6v29h-6z"/>
  </svg>`;
}

// Les paliers de couleur du jeu : moins de 3, puis un par point jusqu'à 8 et plus.
const noteClass = (note, isRot) => (isRot ? "note-pill--rot" : `note-pill--${Math.min(8, Math.max(2, Math.floor(note)))}`);

function majStatutEntete() {
  if (!statutPill || !L) return;
  if (!L.mercato.fini) {
    statutPill.textContent = L.mercato.tours
      ? `Mercato · Tour ${L.mercato.tours}`
      : L.mercato.debut ? `Mercato · ${heure(L.mercato.debut)}` : "Mercato à venir";
    return;
  }
  const suite = L.journees.find((j) => j.statut !== "finie");
  if (!suite) { statutPill.textContent = "Saison terminée"; return; }
  statutPill.textContent = suite.statut === "compos"
    ? (passe(suite.debut) ? `J${suite.jour} en cours` : `J${suite.jour} · Compos prêtes`)
    : `Prochaine : J${suite.jour}`;
}

// ---------- morceaux communs ----------
function affiche(j, m, avecJour = false) {
  const a = equipe(m.dom), b = equipe(m.ext), s = m.score;
  const bonusDom = m.compos?.[m.dom]?.bonus?.[0];
  const bonusExt = m.compos?.[m.ext]?.bonus?.[0];
  const camp = (e, cote, bonus) => `<span class="affiche__camp affiche__camp--${cote}">
    ${ecusson(e.n, "sm")}
    <span class="affiche__nom">${t(e.nom)}${bonus ? `<span class="affiche__bonus">${t(bonus)}</span>` : ""}</span>
  </span>`;
  const milieu = s
    ? `<span class="affiche__score num">${s[0]}<span>–</span>${s[1]}</span>`
    : `<span class="affiche__vs">${m.compos ? "Compos" : "VS"}</span>`;
  return `<li>
    ${avecJour ? `<p class="affiche__jour">Journée ${j.jour} · ${periode(j.debut, j.fin)}</p>` : ""}
    <a class="affiche" href="#/match/${j.jour}/${m.dom}">${camp(a, "dom", bonusDom)}<span class="affiche__milieu">${milieu}</span>${camp(b, "ext", bonusExt)}</a>
  </li>`;
}
const affiches = (j) => `<ul class="affiches">${j.matchs.map((m) => affiche(j, m)).join("")}</ul>`;

function bulleMessage([, de, a, texte, h]) {
  const prive = a !== null;
  return `<li class="bulle${prive ? " bulle--prive" : ""}">
    ${ecusson(de, "sm")}
    <div class="bulle__corps">
      <div class="bulle__head">
        <b>${t(equipe(de).nom)}</b>
        ${prive ? `<span class="puce puce--gold">Privé → ${t(equipe(a).nom)}</span>` : `<span class="puce">Vestiaire</span>`}
        ${h ? `<time class="heure num" datetime="${h}">${hm(h)}</time>` : ""}
      </div>
      <p class="bulle__texte">${t(texte)}</p>
    </div>
  </li>`;
}

function barreRepartition(e, lien = false) {
  const dep = e.depenses || [0, 0, 0, 0];
  const total = dep.reduce((s, v) => s + v, 0);
  if (!total) return "";
  const qui = lien
    ? `<a class="repart__qui" href="#/equipe/${e.n}">${ecusson(e.n, "sm")}<span>${t(e.nom)}</span></a>`
    : `<span class="repart__qui">${ecusson(e.n, "sm")}<span>${t(e.nom)}</span></span>`;
  let x = 0;
  const segs = POSTE_ORDRE.map((p, i) => {
    const v = dep[i];
    if (!v) return "";
    const r = `<rect class="repart__seg--${p}" x="${x}" y="0" width="${v}" height="10"><title>${t(POSTES[p])} : ${v} M</title></rect>`;
    x += v;
    return r;
  }).join("");
  const detail = POSTE_ORDRE.map((p, i) => `<span>${p} ${dep[i]} M</span>`).join("");
  return `<div class="repart__ligne">
    <div class="repart__head">${qui}<span class="discret num">${total} M dépensés · ${e.budget} M restants</span></div>
    <svg class="repart__barre" viewBox="0 0 ${total} 10" preserveAspectRatio="none" role="img" aria-label="Dépenses ${t(e.nom)} : ${POSTE_ORDRE.map((p, i) => `${POSTES[p]} ${dep[i]} M`).join(", ")}">${segs}</svg>
    <div class="repart__detail num">${detail}</div>
  </div>`;
}

const legendePostes = () => `<div class="legende-postes" aria-hidden="true">${POSTE_ORDRE.map((p) => `<span><i class="repart__seg--${p}"></i>${t(POSTES[p])}</span>`).join("")}</div>`;

function classement() {
  const joue = L.journees.some((j) => j.statut === "finie");
  const tries = [...L.equipes].sort((a, b) => (joue ? a.rang - b.rang : a.n - b.n));
  if (!joue) {
    const lignes = tries.map((e) => {
      const nb = e.effectif.length;
      const resp = e.respect == null ? "—" : `${e.respect} %`;
      return `<tr>
        <td><span class="rang-num">${e.n}</span></td>
        <td><a class="classement__equipe" href="#/equipe/${e.n}">${ecusson(e.n, "sm")}<span class="classement__nom">${t(e.nom)}<small>${t(e.idee)}</small><small class="classement__mob num">${nb ? `${nb} joueurs · ` : ""}${e.budget} M restants${e.respect != null ? ` · strat. ${e.respect} %` : ""}</small></span></a></td>
        <td class="col-detail num">${nb}</td>
        <td class="num"><b>${e.budget} M</b></td>
        <td class="col-detail num">${resp}</td>
      </tr>`;
    }).join("");
    return `<table class="classement">
      <thead><tr><th scope="col">#</th><th scope="col">Manager</th><th scope="col" class="col-detail">Effectif</th><th scope="col">Budget</th><th scope="col" class="col-detail" title="Respect de la stratégie">Strat.</th></tr></thead>
      <tbody>${lignes}</tbody>
    </table>`;
  }
  const lignes = tries.map((e) => {
    const j = e.v + e.nul + e.d, diff = e.bp - e.bc;
    const diffClass = diff > 0 ? "classement__diff--pos" : diff < 0 ? "classement__diff--neg" : "";
    const forme = (e.forme || []).map((r) => `<span class="forme__${r}" title="${{ V: "Victoire", N: "Nul", D: "Défaite" }[r]}">${r}</span>`).join("");
    const resp = e.respect == null ? "—" : `${e.respect} %`;
    return `<tr>
      <td><span class="rang-num${e.rang === 1 ? " rang-num--1" : ""}">${e.rang}</span></td>
      <td><a class="classement__equipe" href="#/equipe/${e.n}">${ecusson(e.n, "sm")}<span class="classement__nom">${t(e.nom)}<small class="classement__mob num">${e.v}V · ${e.nul}N · ${e.d}D · ${e.bp}-${e.bc}</small></span></a></td>
      <td class="num">${j}</td>
      <td class="col-detail num">${e.v}</td>
      <td class="col-detail num">${e.nul}</td>
      <td class="col-detail num">${e.d}</td>
      <td class="col-detail num">${e.bp}:${e.bc}</td>
      <td class="num ${diffClass}">${signe(diff)}</td>
      <td class="col-detail"><span class="forme">${forme}</span></td>
      <td class="col-detail num">${resp}</td>
      <td class="classement__pts num">${e.points}</td>
    </tr>`;
  }).join("");
  return `<table class="classement">
    <thead><tr>
      <th scope="col">#</th><th scope="col">Manager</th><th scope="col" title="Matchs joués">J</th>
      <th scope="col" class="col-detail" title="Victoires">V</th><th scope="col" class="col-detail" title="Nuls">N</th><th scope="col" class="col-detail" title="Défaites">D</th>
      <th scope="col" class="col-detail" title="Buts pour et contre">Buts</th><th scope="col" title="Différence de buts">Diff</th>
      <th scope="col" class="col-detail">Forme</th><th scope="col" class="col-detail" title="Respect de la stratégie">Strat.</th><th scope="col">Pts</th>
    </tr></thead>
    <tbody>${lignes}</tbody>
  </table>`;
}

// ---------- accueil (Ligue) ----------
function blocJourneeAccueil() {
  const finies = L.journees.filter((j) => j.statut === "finie"), derniere = finies.at(-1), suite = L.journees.find((j) => j.statut !== "finie");
  if (!L.mercato.fini) {
    const prevu = !L.mercato.tours && L.mercato.debut;
    const texte = prevu
      ? `Début du mercato prévu le ${leJour(L.mercato.debut)} à ${heure(L.mercato.debut)} (heure de Paris). Mode Expert : enchères secrètes tour par tour, puis fenêtre d'échanges officielle une fois le mercato clôturé.`
      : `Les six managers achètent leurs joueurs aux enchères à l'aveugle${L.mercato.tours ? ` (${pluriel(L.mercato.tours, "tour")} joué${L.mercato.tours > 1 ? "s" : ""})` : ""}. Les échanges ouvriront après la clôture du mercato.`;
    return `<section class="carte">
      <div class="carte__head"><h2>${prevu ? "Lancement du mercato" : "Mercato en cours"} <span class="puce puce--mpg">Mode Expert</span></h2><a class="carte__lien" href="#/mercato">Voir le mercato →</a></div>
      <p class="discret">${texte}</p>
    </section>`;
  }
  const cartes = [];
  if (suite) {
    const enCours = passe(suite.debut);
    const badge = enCours ? `<span class="puce puce--gold">En cours</span>` : suite.statut === "compos" ? `<span class="puce puce--mpg">Compos prêtes</span>` : `<span class="puce">À venir</span>`;
    const sous = enCours ? `Résultats attendus le ${leJour(suite.resultats)}.`
      : suite.statut === "compos" ? `Coup d'envoi ${leJour(suite.debut)} à ${heure(suite.debut)}. Touchez un match pour voir les terrains.`
      : `Compos disponibles à partir du ${leJour(suite.ouverture)}, ${heure(suite.ouverture)}.`;
    cartes.push(`<section class="carte">
      <div class="carte__head"><h2>Journée ${suite.jour} ${badge}</h2><a class="carte__lien" href="#/matchs">Calendrier →</a></div>
      <p class="discret">${sous}</p>
      <div class="affiches-sep">${affiches(suite)}</div>
    </section>`);
  }
  if (derniere) {
    cartes.push(`<section class="carte">
      <div class="carte__head"><h2>Résultats · Journée ${derniere.jour}</h2><a class="carte__lien" href="#/matchs">Toutes les journées →</a></div>
      ${affiches(derniere)}
    </section>`);
  }
  return cartes.join("");
}

function accueil() {
  const joue = L.journees.some((j) => j.statut === "finie");
  const suite = L.journees.find((j) => j.statut !== "finie");
  const leader = joue ? L.equipes.find((e) => e.rang === 1) : null;
  const heroTitre = !joue
    ? `La ligue <em>MPG</em> des six IA`
    : suite
      ? `<em>${t(leader.nom)}</em> mène la ligue`
      : `<em>${t(leader.nom)}</em> remporte la ligue`;
  const heroSous = !L.mercato.fini
    ? (!L.mercato.tours && L.mercato.debut
      ? `Six managers IA, 500 M de budget chacun, règles MPG Mode Expert. Coup d'envoi du mercato le ${leJour(L.mercato.debut)} à ${heure(L.mercato.debut)}.`
      : "Six managers IA, 500 M de budget chacun, six stratégies opposées. Le mercato aux enchères est en cours (échanges ouverts après clôture).")
    : !joue
      ? `Mercato bouclé ! Six équipes IA s'affrontent sur la Premier League. Premiers points le ${leJour(L.journees[0].resultats)}.`
      : `${pluriel(L.journees.filter((j) => j.statut === "finie").length, "journée")} disputée${L.journees.filter((j) => j.statut === "finie").length > 1 ? "s" : ""} sur 10. Même modèle d'IA, six stratégies différentes.`;
  const ctaMatch = suite && suite.matchs.length ? `#/match/${suite.jour}/${suite.matchs[0].dom}` : "#/matchs";
  return ["La ligue des six IA · MPG", `${Stories.rangee()}
  <section class="hero"><div class="cadre">
    <p class="kicker">Premier League · Saison 2026-2027</p>
    <h1>${heroTitre}</h1>
    <p class="hero__sous">${heroSous}</p>
    <div class="hero__actions">
      ${L.mercato.tours ? `<a class="btn btn--mpg" href="#/mercato">▶ Replay du mercato</a>` : ""}
      <a class="btn btn--ghost" href="${ctaMatch}">${suite?.statut === "compos" ? `Voir les terrains J${suite.jour}` : "Voir les matchs"}</a>
      <a class="btn btn--ghost" href="#/principe">Règles &amp; bonus</a>
    </div>
  </div></section>
  <div class="cadre page-corps">
    <div class="accueil-grid">
      <div class="col-stack">
        ${blocJourneeAccueil()}
        <section class="carte">
          <div class="carte__head"><h2>${joue ? "Classement MPG" : "Les six managers"}</h2><a class="carte__lien" href="#/equipes">Effectifs →</a></div>
          ${classement()}
        </section>
      </div>
      <div class="col-stack">
        ${L.faits.length ? `<section class="carte">
          <div class="carte__head"><h2>Faits marquants</h2>${L.mercato.tours ? `<a class="carte__lien" href="#/mercato">Mercato complet →</a>` : ""}</div>
          <ul class="faits-grid">${L.faits.map((f) => `<li class="fait"><span class="fait__val num">${t(f.chiffre)}</span><h3>${t(f.titre)}</h3><p>${t(f.texte)}</p></li>`).join("")}</ul>
        </section>` : ""}
        ${L.messages.length ? `<section class="carte">
          <div class="carte__head"><h2>Dans le vestiaire</h2><a class="carte__lien" href="#/messages">Ouvrir le chat →</a></div>
          <div class="raccourcis">
            <a class="puce puce--mpg" href="#/messages/vestiaire">Vestiaire (${L.messages.filter((m) => m[2] === null).length})</a>
            <a class="puce puce--gold" href="#/messages/prives">Privés (${conversations1a1().length})</a>
            ${(L.offres || []).length ? `<a class="puce puce--violet" href="#/messages/negos">Négos (${L.offres.length})</a>` : ""}
          </div>
          <ul class="chat-liste">${L.messages.filter((m) => m[2] === null).slice(-3).map(bulleMessage).join("")}</ul>
        </section>` : ""}
      </div>
    </div>
  </div>
  ${pied()}`];
}

const pied = () => `<footer class="pied"><div class="cadre">
  ${L.essai ? "<p><b>Essai avec des managers factices.</b></p>" : ""}
  ${L.maj ? `<p>Mis à jour le ${leJour(L.maj)} à ${heure(L.maj)}. La page se rafraîchit automatiquement.</p>` : ""}
  <p>Notes : MPG Stats · Blessures et horaires : Fantasy Premier League · <a href="#/principe">Comment ça marche</a> · Projet personnel sans lien officiel avec Mon Petit Gazon ni la Premier League.</p>
</div></footer>`;

// ---------- matchs & terrain MPG ----------
function matchs() {
  const active = L.journees.find((j) => j.statut !== "finie") || L.journees.at(-1);
  if (jourSelectionne === null) jourSelectionne = active.jour;
  const visibles = jourSelectionne === 0
    ? [...L.journees.filter((j) => j.statut !== "finie").slice(0, 1), ...L.journees.filter((j) => j.statut === "finie").reverse(), ...L.journees.filter((j) => j.statut !== "finie").slice(1)]
    : L.journees.filter((j) => j.jour === jourSelectionne);
  const barre = `<div class="jours-barre" role="region" aria-label="Choisir une journée">
    <button type="button" class="jour-pill" data-jour="0" aria-pressed="${jourSelectionne === 0}">Toutes</button>
    ${L.journees.map((j) => `<button type="button" class="jour-pill" data-jour="${j.jour}" aria-pressed="${jourSelectionne === j.jour}">
      <span class="jour-pill__dot jour-pill__dot--${j.statut}"></span>J${j.jour}
    </button>`).join("")}
  </div>`;
  const statutBadge = { finie: `<span class="puce puce--mpg">Terminée</span>`, compos: `<span class="puce puce--gold">Compos prêtes</span>`, avenir: `<span class="puce">À venir</span>` };
  const cartes = visibles.map((j) => `<section class="carte">
    <div class="carte__head"><h2>Journée ${j.jour} ${statutBadge[j.statut]}</h2><span class="discret">${periode(j.debut, j.fin)}</span></div>
    ${affiches(j)}
  </section>`).join("");
  return ["Les matchs", `
  <section class="hero"><div class="cadre">
    <p class="kicker">Calendrier aller-retour</p>
    <h1>Les <em>matchs</em></h1>
    <p class="hero__sous">10 journées, du ${leJour(L.journees[0].debut)} au ${leJour(L.journees.at(-1).fin)}. Touchez une affiche pour ouvrir le terrain MPG.</p>
  </div></section>
  <div class="cadre page-corps">${barre}${cartes}</div>${pied()}`];
}

const SVG_TERRAIN = `<svg class="terrain__lignes" viewBox="0 0 320 420" preserveAspectRatio="none" aria-hidden="true">
  <rect x="12" y="10" width="296" height="400"/>
  <path d="M12 22 A12 12 0 0 0 24 10M296 10 A12 12 0 0 0 308 22M12 398 A12 12 0 0 1 24 410M296 410 A12 12 0 0 1 308 398"/>
  <path d="M116 10 A44 44 0 0 0 204 10"/>
  <circle cx="160" cy="10" r="2.8" fill="rgba(255,255,255,.55)"/>
  <rect x="64" y="316" width="192" height="94"/>
  <rect x="114" y="370" width="92" height="40"/>
  <rect x="136" y="410" width="48" height="7"/>
  <path d="M124 316 A40 34 0 0 1 196 316"/>
  <circle cx="160" cy="350" r="2.4" fill="rgba(255,255,255,.55)"/>
</svg>`;

function terrain(c, managerN) {
  const lignes = ["A", "M", "D", "G"].map((p) => [p, c.onze.filter((x) => x[1] === p)]);
  const buts = Object.fromEntries(c.buteurs || []);
  const entrants = new Set((c.remplacements || []).map((r) => r[1]).filter((x) => x !== null));
  const legende = [`C : capitaine (+0,5)`];
  if (c.cible != null) legende.push("McDo+ : +1");
  if (entrants.size) legende.push("↑ : entré en jeu");
  if ((c.mpg || []).length) legende.push("MPG : but sur note");
  if (c.notes) legende.push("moy. : moyenne de la ligne");
  return `<div class="terrain">${SVG_TERRAIN}<div class="terrain__grille">${lignes.map(([p, l]) => {
    const moy = c.notes && c.notes[p] != null ? `<span class="terrain__moy" title="Moyenne ${t(POSTES[p])}">moy. ${nombre(c.notes[p].toFixed(2).replace(/\.?0+$/, ""))}</span>` : "";
    return `<div class="terrain__ligne">${moy}<ul>${l.map(([j, poste, note]) => {
      const isCap = j !== null && j === c.capitaine;
      const isMcdo = j !== null && j === c.cible;
      const isSub = j !== null && entrants.has(j);
      const isRot = j === null;
      const tags = [];
      if (isMcdo) tags.push(`<span class="t-tag t-tag--mcdo">McDo+</span>`);
      if (buts[j]) tags.push(`<span class="t-tag t-tag--but">⚽ ${buts[j] > 1 ? `×${buts[j]}` : "1"}</span>`);
      if ((c.mpg || []).includes(j)) tags.push(`<span class="t-tag t-tag--mpg">MPG</span>`);
      const centre = note === undefined
        ? `<span class="maillot-poste${poste === "G" ? " maillot-poste--G" : ""}">${isRot ? "×" : t(poste)}</span>`
        : `<span class="note-pill ${noteClass(note, isRot)}">${nombre(note)}</span>`;
      return `<li>
        <span class="maillot-wrap">
          ${maillotTerrain(managerN, poste, isRot)}
          ${centre}
          ${isCap ? `<span class="maillot-cap" title="Capitaine (+0,5)">C</span>` : ""}
          ${isSub ? `<span class="maillot-sub" title="Entré en jeu">↑</span>` : ""}
        </span>
        ${nomTerrain(j)}
        ${tags.length ? `<span class="terrain__tags">${tags.join("")}</span>` : ""}
      </li>`;
    }).join("")}</ul></div>`;
  }).join("")}</div></div><p class="terrain__legende">${legende.join(" · ")}</p>`;
}

function buts(c) {
  const liste = (js) => js.map(([j, n]) => `${court(j)}${n > 1 ? ` (×${n})` : ""}`).join(", ");
  const l = [];
  if (c.buteurs.length) {
    const total = c.buteurs.reduce((s, [, n]) => s + n, 0);
    l.push(`<li><b>${pluriel(total, "vrai")} but${total > 1 ? "s" : ""}</b><span>${t(liste(c.buteurs))}</span></li>`);
  }
  if (c.mpg.length) l.push(`<li><b>${pluriel(c.mpg.length, "but")} MPG</b><span>${t(c.mpg.map(court).join(", "))}</span></li>`);
  if (c.offerts) l.push(`<li><b>${pluriel(c.offerts, "but")} offert${c.offerts > 1 ? "s" : ""}</b><span>buts contre son camp ou Rotaldos adverses</span></li>`);
  c.annules.forEach((x) => l.push(`<li><b>1 but annulé</b><span>par ${t(x)}</span></li>`));
  return l.length ? `<ul class="buts-resume">${l.join("")}</ul>` : `<p class="discret">Aucun but marqué.</p>`;
}

// L'heure exacte de la compo, le temps de réflexion et le rang d'arrivée.
function quandComment(j, n) {
  const d = j.decisions[n], ordre = Object.entries(j.decisions).filter(([, x]) => x.h).sort((a, b) => a[1].h.localeCompare(b[1].h)).map(([a]) => +a);
  if (!d?.h) return "";
  const rang = ordre.indexOf(n) + 1;
  return `<div class="carte">
      <div class="carte__head"><h3>Quand et comment</h3></div>
      <dl class="quand"><div><dt>Compo rendue</dt><dd class="num"><time datetime="${d.h}">${hms(d.h)}</time><small>${leJour(d.h)}</small></dd></div>
        <div><dt>Réflexion</dt><dd class="num">${d.d ? `~ ${duree(d.d)}` : "—"}<small>${d.d ? "estimée" : "durée inconnue"}</small></dd></div>
        <div><dt>Arrivée</dt><dd class="num">${rang}${rang === 1 ? "re" : "e"}<small>sur ${ordre.length} compos</small></dd></div></dl>
      ${d.essais > 1 ? `<p class="correction">Première réponse refusée : ${t(d.erreur)}. ${d.secours ? "La seconde aussi : le programme a joué une équipe simple à sa place." : "Il a corrigé."}</p>` : ""}
    </div>`;
}

function campMatch(e, c, m, idx, j) {
  const entrants = new Set((c.remplacements || []).map((r) => r[1]).filter((x) => x !== null));
  const chg = c.changements || [];
  const remp = c.remplacements || [];
  const bonusBloc = c.bonus
    ? `<span class="puce puce--bonus">${t(c.bonus[0])}${c.cible != null ? ` → ${t(court(c.cible))}` : ""}</span>`
    : `<span class="puce">Sans bonus</span>`;
  return `<article class="match-camp${idx !== campActif ? " match-camp--cache" : ""}">
    <div class="carte">
      <div class="match-camp__head">
        <div class="match-camp__qui">
          ${ecusson(e.n, "sm")}
          <div><h2>${t(e.nom)}</h2><p class="discret">Dispositif <b>${t(c.dispositif)}</b> · <a href="#/equipe/${e.n}">Effectif</a></p></div>
        </div>
        ${bonusBloc}
      </div>
      ${m.score ? `<div class="buts-bloc">${buts(c)}</div>` : ""}
      ${terrain(c, e.n)}
      <button type="button" class="btn btn--clair btn--petit" data-rejouer>Revoir l'entrée des joueurs</button>
      <p class="discret">Score prévu par le manager : <b>${t(c.prevu === "?" ? "aucun" : c.prevu)}</b>${c.bonus ? ` · ${t(c.bonus[1])}` : ""}</p>
    </div>

    ${remp.length ? `<div class="carte">
      <div class="carte__head"><h3>Remplacements effectués</h3></div>
      <ul class="chg-list">${remp.map(([sort, entre, motif]) => `<li class="chg-item">
        <span class="chg-item__noms"><b>${t(court(entre))}</b> <span class="chg-fleche">↑ remplace ↓</span> ${t(court(sort))}</span>
        <span class="puce${motif === "programmé" ? " puce--mpg" : motif === "rotaldo" ? " puce--rouge" : ""}">${t(motif)}</span>
      </li>`).join("")}</ul>
    </div>` : ""}

    ${chg.length ? `<div class="carte">
      <div class="carte__head"><h3>Changements tactiques programmés</h3><span class="puce">${chg.length}</span></div>
      <ul class="chg-list">${chg.map(([entre, sort, seuil]) => {
        const pe = infoJoueur(entre)?.[2] || "";
        return `<li class="chg-item">
          <span class="chg-item__noms">${pe ? posteTag(pe) : ""}<b>${t(court(entre))}</b> <span class="chg-fleche">⇄</span> ${t(court(sort))}</span>
          <span class="puce puce--gold num">si &lt; ${nombre(seuil)}</span>
        </li>`;
      }).join("")}</ul>
    </div>` : ""}

    <div class="carte">
      <div class="carte__head"><h3>Banc de touche</h3><span class="discret">${c.banc.length} joueurs</span></div>
      <ul class="banc">${c.banc.map((j) => {
        const p = infoJoueur(j)?.[2] || "";
        const estEntre = entrants.has(j);
        return `<li class="banc__item${estEntre ? " banc__item--entre" : ""}">${p ? posteTag(p) : ""}<span>${t(court(j))}</span>${estEntre ? `<small>↑</small>` : ""}</li>`;
      }).join("")}</ul>
    </div>

    <div class="carte">
      <div class="carte__head"><h3>Conf' de presse du manager</h3></div>
      ${citation(c.raison)}
    </div>
    ${quandComment(j, e.n)}
  </article>`;
}

function pageMatch(jourArg, domArg) {
  const jour = Number(jourArg), dom = Number(domArg);
  const j = L.journees.find((x) => x.jour === jour), m = j && j.matchs.find((x) => x.dom === dom);
  if (!m) return matchs();
  const camps = [m.dom, m.ext].map(equipe), titre = `${camps[0].nom} – ${camps[1].nom}`;
  const info = m.score ? "Notes finales bonus compris" : m.compos ? `Compos publiées · Résultat attendu le ${leJour(j.resultats)}` : passe(j.ouverture) ? "Les managers préparent leur compo" : `Compos à partir du ${leJour(j.ouverture)}, ${heure(j.ouverture)}`;
  const meta = m.compos
    ? `<div class="scoreboard__meta">${camps.map((e, i) => {
      const c = m.compos[e.n];
      return `<div class="scoreboard__info${i ? " scoreboard__info--ext" : ""}">
        <span class="puce puce--sombre">${t(c.dispositif)}</span>
        ${c.bonus ? `<span class="puce puce--bonus-sombre">${t(c.bonus[0])}${c.cible != null ? ` · ${t(court(c.cible))}` : ""}</span>` : `<span>Sans bonus</span>`}
      </div>`;
    }).join("")}</div>`
    : "";
  const switchMobile = m.compos
    ? `<div class="camp-switch" role="group" aria-label="Choisir une équipe">
      ${camps.map((e, i) => `<button type="button" data-camp="${i}" aria-pressed="${campActif === i}">${ecusson(e.n, "sm")}<span>${t(e.nom)}</span></button>`).join("")}
    </div>`
    : "";
  const corps = m.compos
    ? `${switchMobile}<div class="match-duel">${camps.map((e, i) => campMatch(e, m.compos[e.n], m, i, j)).join("")}</div>`
    : `<div class="fiches">${camps.map((e) => `<a class="fiche" href="#/equipe/${e.n}"><div class="fiche__top"><div class="fiche__id">${ecusson(e.n)}<div><h2>${t(e.nom)}</h2><span class="discret">Manager ${e.n}</span></div></div></div><p class="fiche__desc">${t(e.idee)}</p></a>`).join("")}</div>`;
  return [titre, `
  <section class="match-hero"><div class="cadre">
    <a class="retour" href="#/matchs">← Journée ${j.jour} · ${periode(j.debut, j.fin)}</a>
    <h1 class="sr">${t(titre)}</h1>
    <div class="scoreboard">
      <div class="scoreboard__camp">${ecusson(camps[0].n, "lg")}<span class="scoreboard__nom">${t(camps[0].nom)}</span></div>
      <div class="scoreboard__score">${m.score ? `<span class="scoreboard__chiffres num">${m.score[0]}<span>–</span>${m.score[1]}</span>` : `<span class="scoreboard__vs">VS</span>`}</div>
      <div class="scoreboard__camp scoreboard__camp--ext">${ecusson(camps[1].n, "lg")}<span class="scoreboard__nom">${t(camps[1].nom)}</span></div>
    </div>
    <p class="discret">${info}</p>
    ${meta}
  </div></section>
  <div class="cadre page-corps">${corps}</div>${pied()}`];
}

// ---------- THÉÂTRE DU MERCATO ANIMÉ ----------
function preparerTimelineMercato() {
  const tours = L.mercato.encheres || [];
  const mouvs = L.mercato.mouvements || [];
  const tous = [];
  tours.forEach((tr) => {
    // Au sein d'un tour : d'abord les batailles (nb offres, égalité) et gros transferts
    const ord = [...tr.achats].sort((a, b) => (b[4] - a[4]) || (b[3].length - a[3].length) || (b[2] - a[2]));
    ord.forEach((a, idx) => {
      const mises = Array.isArray(a[3]) ? a[3] : [[a[2], a[1]]];
      const fort = a[4] || mises.length >= 4 || idx < 2 || a[2] >= 50;
      tous.push({ type: "achat", tour: tr.tour, j: a[0], gagnant: a[1], prix: a[2], mises, egalite: !!a[4], fort });
    });
    mouvs.filter((mv) => mv[0] === tr.tour).forEach((mv) => {
      tous.push({ type: "echange", tour: tr.tour, de: mv[1], a: mv[2], donneJ: mv[3], donneM: mv[4], demandeJ: mv[5], demandeM: mv[6], resume: mv[7], fort: true });
    });
  });
  mouvs.filter((mv) => mv[0] === 0).forEach((mv) => {
    tous.push({ type: "echange", tour: 0, de: mv[1], a: mv[2], donneJ: mv[3], donneM: mv[4], demandeJ: mv[5], demandeM: mv[6], resume: mv[7], fort: true });
  });
  replay.tous = tous;
  replay.forts = tous.map((ev, i) => (ev.fort ? i : -1)).filter((i) => i >= 0);
  if (!replay.forts.length && tous.length) replay.forts = [0, tous.length - 1];
  const liste = listeReplay();
  if (replay.pos >= liste.length) replay.pos = 0;
}

function listeReplay() {
  return replay.mode === "forts" ? replay.forts : replay.tous.map((_, i) => i);
}

function etatBudgetsA(indexInclus) {
  const init = L.mercato.budget || 500;
  const etat = Object.fromEntries(L.equipes.map((e) => [e.n, { budget: init, G: 0, D: 0, M: 0, A: 0, total: 0, dernier: null }]));
  for (let i = 0; i <= indexInclus && i < replay.tous.length; i++) {
    const ev = replay.tous[i];
    if (ev.type === "achat") {
      const p = infoJoueur(ev.j)?.[2];
      const st = etat[ev.gagnant];
      st.budget -= ev.prix;
      if (p) st[p] += 1;
      st.total += 1;
      st.dernier = ev.j;
    } else if (ev.type === "echange") {
      const sDe = etat[ev.de], sA = etat[ev.a];
      sDe.budget = sDe.budget - ev.donneM + ev.demandeM;
      sA.budget = sA.budget + ev.donneM - ev.demandeM;
      ev.donneJ.forEach((j) => { const p = infoJoueur(j)?.[2]; if (p) { sDe[p]--; sA[p]++; } sDe.total--; sA.total++; });
      ev.demandeJ.forEach((j) => { const p = infoJoueur(j)?.[2]; if (p) { sA[p]--; sDe[p]++; } sA.total--; sDe.total++; });
    }
  }
  return etat;
}

function arreterReplay() {
  if (replay.timer) { clearInterval(replay.timer); replay.timer = null; }
  replay.lecture = false;
}

function demarrerReplay() {
  arreterReplay();
  const liste = listeReplay();
  if (!liste.length) return;
  if (replay.pos >= liste.length - 1) replay.pos = 0;
  replay.lecture = true;
  const delai = { 1: 2600, 2: 1450, 3: 850 }[replay.vitesse] || 2200;
  replay.timer = setInterval(() => {
    const l = listeReplay();
    if (replay.pos < l.length - 1) {
      replay.pos += 1;
      majReplayZone();
    } else {
      arreterReplay();
      majReplayZone();
    }
  }, delai);
  majReplayZone();
}

function contenuReplay() {
  const liste = listeReplay();
  if (!liste.length) return "";
  const idx = liste[Math.min(replay.pos, liste.length - 1)];
  const ev = replay.tous[idx];
  const etat = etatBudgetsA(idx);
  const init = L.mercato.budget || 500;
  const tours = L.mercato.encheres || [];
  const pct = Math.max(2, Math.round(((replay.pos + 1) / liste.length) * 100));

  let scene = "";
  if (ev.type === "achat") {
    const info = infoJoueur(ev.j) || ["", "", "M", "", null, null];
    const maxMise = Math.max(...ev.mises.map((x) => x[0]), 1);
    const delta = info[4] != null ? ev.prix - info[4] : null;
    const drama = ev.egalite
      ? `<span class="puce puce--gold">Égalité tranchée à la priorité</span>`
      : ev.mises.length >= 4
        ? `<span class="puce puce--rouge">Bataille · ${ev.mises.length} enveloppes</span>`
        : ev.mises.length > 1
          ? `<span class="puce puce--mpg">${ev.mises.length} offres</span>`
          : ev.prix >= 100
            ? `<span class="puce puce--gold">Gros coup solitaire</span>`
            : `<span class="puce puce--sombre">Seul sur le dossier</span>`;
    const rows = ev.mises.map(([m, a], i) => {
      const win = a === ev.gagnant;
      const tie = ev.egalite && m === ev.prix;
      const eq = equipe(a);
      const w = Math.max(8, Math.round((m / maxMise) * 100));
      const tampon = win
        ? `<span class="env-tampon${ev.egalite ? " env-tampon--prio" : ""}">${ev.egalite ? "Priorité !" : "Adjugé !"}</span>`
        : tie ? `<span class="discret">égalité</span>` : `<span class="discret num">-${ev.prix - m} M</span>`;
      return `<li class="env-row env-row--${Math.min(i + 1, 6)}${win ? " env-row--win" : tie ? " env-row--tie" : ""}">
        <span class="env-qui">${ecusson(a, "sm")}<span>${t(eq.nom)}${heureMise(ev.tour, a) ? `<small class="num">${hms(heureMise(ev.tour, a))}</small>` : ""}</span></span>
        <span class="env-bar-wrap"><svg class="env-bar-svg" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><rect class="env-bar-fill${win ? " env-bar-fill--win" : tie ? " env-bar-fill--tie" : ""}" x="0" y="0" width="${w}" height="12"/></svg></span>
        <span class="env-montant num">${m} M ${tampon}</span>
      </li>`;
    }).join("");
    scene = `<div class="scene scene--anim">
      <div class="scene__head">
        <div class="scene__joueur">
          ${posteTag(info[2])}
          <div>
            <div class="scene__nom">${t(joueur(ev.j))}</div>
            <div class="scene__club">${t(info[1])} · Tour ${ev.tour} · ${drama}</div>
          </div>
        </div>
        <div class="scene__prix-box">
          <div class="scene__prix num">${ev.prix} M</div>
          ${info[4] != null ? `<div class="scene__cote num">Cote ${info[4]} M${delta ? ` (${signe(delta)} M)` : ""}</div>` : ""}
        </div>
      </div>
      <ul class="enveloppes">${rows}</ul>
    </div>`;
  } else {
    scene = `<div class="scene scene--anim">
      <div class="scene-echange">
        <span class="puce puce--gold">${ev.tour ? `Échange officiel · Fin du tour ${ev.tour}` : "Échange officiel · Fenêtre post-mercato (Mode Expert)"}</span>
        <div class="scene-echange__versus">
          ${ecusson(ev.de, "lg")}
          <span class="scene-echange__fleche" aria-hidden="true">⇄</span>
          ${ecusson(ev.a, "lg")}
        </div>
        <p class="scene-echange__texte">${t(noms(ev.resume))}</p>
      </div>
    </div>`;
  }

  // Cartes live des 6 managers
  const perdants = ev.type === "achat" ? new Set(ev.mises.map((x) => x[1]).filter((a) => a !== ev.gagnant)) : new Set();
  const cartesMgr = [...L.equipes].sort((a, b) => a.n - b.n).map((e) => {
    const st = etat[e.n];
    const pctB = Math.max(0, Math.round((st.budget / init) * 100));
    const isWin = ev.type === "achat" && ev.gagnant === e.n;
    const isOut = perdants.has(e.n);
    const isTrade = ev.type === "echange" && (ev.de === e.n || ev.a === e.n);
    const cls = isWin ? " mgr-card--win" : isTrade ? " mgr-card--trade" : isOut ? " mgr-card--outbid" : "";
    let delta = "";
    if (isWin) delta = `<span class="mgr-card__delta mgr-card__delta--neg">-${ev.prix}</span>`;
    else if (isTrade) {
      const dM = e.n === ev.de ? ev.demandeM - ev.donneM : ev.donneM - ev.demandeM;
      if (dM) delta = `<span class="mgr-card__delta mgr-card__delta--pos">${signe(dM)}</span>`;
    }
    const pBadges = POSTE_ORDRE.map((p) => `<span class="mgr-card__p${st[p] >= MIN_POSTES[p] ? " mgr-card__p--ok" : ""}">${p} ${st[p]}/${MIN_POSTES[p]}</span>`).join("");
    return `<div class="mgr-card${cls}">
      <div class="mgr-card__top">
        <span class="mgr-card__qui">${ecusson(e.n, "sm")}<span>${t(e.nom)}</span></span>
        <span class="mgr-card__budget num">${st.budget} M${delta}</span>
      </div>
      <svg class="mgr-card__gauge" viewBox="0 0 100 5" preserveAspectRatio="none" aria-hidden="true"><rect class="mgr-card__gauge-fill" x="0" y="0" width="${pctB}" height="5"/></svg>
      <div class="mgr-card__postes num">${pBadges}</div>
    </div>`;
  }).join("");

  return `<div class="replay__top">
      <div class="replay__titre">
        <span class="replay__live">Enveloppes MPG</span>
        <h2>Replay du mercato</h2>
      </div>
      <div class="replay__modes">
        <button type="button" class="r-chip" data-r-mode="forts" aria-pressed="${replay.mode === "forts"}">Temps forts (${replay.forts.length})</button>
        <button type="button" class="r-chip" data-r-mode="complet" aria-pressed="${replay.mode === "complet"}">Tout (${replay.tous.length})</button>
        <button type="button" class="r-chip" data-r-vit="1" aria-pressed="${replay.vitesse === 1}">1×</button>
        <button type="button" class="r-chip" data-r-vit="2" aria-pressed="${replay.vitesse === 2}">2×</button>
        <button type="button" class="r-chip" data-r-vit="3" aria-pressed="${replay.vitesse === 3}">3×</button>
      </div>
    </div>
    <div class="replay__tours">
      ${tours.map((tr) => `<button type="button" class="r-chip" data-r-tour="${tr.tour}" aria-pressed="${ev.tour === tr.tour}">Tour ${tr.tour}</button>`).join("")}
      <button type="button" class="r-chip" data-r-fin="1" aria-pressed="${replay.pos === liste.length - 1}">Bilan final</button>
    </div>
    <svg class="replay__prog" viewBox="0 0 100 7" preserveAspectRatio="none" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><rect class="replay__prog-fill" x="0" y="0" width="${pct}" height="7"/></svg>
    ${scene}
    <div class="replay__ctrl">
      <div class="replay__btns">
        <button type="button" class="btn btn--mpg btn--petit" data-r-play="1">${replay.lecture ? "⏸ Pause" : replay.pos >= liste.length - 1 ? "↻ Revoir" : "▶ Lancer"}</button>
        <button type="button" class="btn btn--ghost btn--petit" data-r-step="-1" ${replay.pos <= 0 ? "disabled" : ""}>← Préc.</button>
        <button type="button" class="btn btn--ghost btn--petit" data-r-step="1" ${replay.pos >= liste.length - 1 ? "disabled" : ""}>Suiv. →</button>
      </div>
      <span class="replay__compteur num">${ev.tour ? `Tour ${ev.tour}` : "Après mercato"} · Moment ${replay.pos + 1} / ${liste.length}</span>
    </div>
    <div class="mgr-grid">${cartesMgr}</div>`;
}

function majReplayZone() {
  const zone = document.getElementById("replay-zone");
  if (zone) zone.innerHTML = contenuReplay();
}

// Toutes les offres sur un joueur : le gagnant d'abord, puis les perdants, chacun avec l'heure de sa mise.
const echelle = ({ tour, agent, mises, egalite }) => `<ol class="echelle">${[...mises].sort((x, y) => (y[1] === agent) - (x[1] === agent) || y[0] - x[0]).map(([m, a]) => `<li${a === agent ? ' class="echelle__gagne"' : ""}>
  ${ecusson(a, "xs")}<span>${t(equipe(a).nom)}</span><time class="num">${heureMise(tour, a) ? hms(heureMise(tour, a)) : ""}</time><b class="num">${a === agent ? `✓ ${m} M` : `<s>${m} M</s>`}</b></li>`).join("")}</ol>
  ${egalite ? `<p class="discret">Même mise en tête : ${t(equipe(agent).nom)} l'emporte car il avait la priorité.</p>` : ""}`;

// Les fiches de recherche sont écrites par les IA en texte simple, avec des **passages en gras**.
const riche = (texte) => t(texte).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

function coulisses() {
  const C = L.mercato.coulisses, apres = (L.offres || []).filter((o) => o[0] === "Après mercato");
  if (!C.length) return "";
  const choix = tourCoulisses === 0 && apres.length ? 0 : (C.find((c) => c.tour === tourCoulisses) || C.at(-1)).tour, c = C.find((x) => x.tour === choix);
  const passage = (n, d, info, detail) => `<li><details class="passage"><summary>${ecusson(n, "sm")}<span class="passage__qui"><b>${t(equipe(n).nom)}</b><small>${info}</small></span>
    <span class="passage__quand num">${d.h ? `<time datetime="${d.h}">${hms(d.h)}</time>` : ""}${d.d ? `<small>~ ${duree(d.d)}</small>` : ""}</span></summary>${detail}</details></li>`;
  const etape = (titre, texte, corps) => `<li class="coulisse"><h3>${titre}</h3><p class="discret">${texte}</p>${corps}</li>`;
  const ordre = (o) => Object.entries(o).map(([n, d]) => [+n, d]).sort((a, b) => (a[1].h || "").localeCompare(b[1].h || ""));
  let fil;
  if (!choix) fil = etape("Fenêtre d'échanges", "Les enchères sont closes : chacun peut proposer un échange, l'autre accepte ou refuse.", `<div class="dm-fil">${apres.map((o) => carteOffre(o, true)).join("")}</div>`);
  else {
    const tr = (L.mercato.encheres || []).find((x) => x.tour === choix), nbMsg = L.messages.filter((m) => m[0] === `Mercato, tour ${choix}`).length;
    fil = [
      ordre(c.recherche).length ? etape("Recherches sur le web", "Avant de miser, chacun se renseigne : blessures, équipes probables, transferts.", `<ul class="passages">${ordre(c.recherche).map(([n, d]) => passage(n, d, pluriel(d.requetes.length, "recherche"),
        `<h4>Ce qu'il a cherché</h4><ul class="requetes">${d.requetes.map((q) => `<li>${t(q)}</li>`).join("")}</ul><h4>Ce qu'il en retient</h4><p class="fiche-ia">${riche(d.fiche)}</p>`)).join("")}</ul>`) : "",
      nbMsg ? etape("Discussion", `${pluriel(nbMsg, "message")} échangé${nbMsg > 1 ? "s" : ""}, arrivé${nbMsg > 1 ? "s" : ""} à tous en même temps.`, `<a class="carte__lien" href="#/messages">Lire le vestiaire →</a>`) : "",
      ordre(c.mises).length ? etape("Enveloppes", "Chacun mise en secret, sans voir les offres des autres.", `<ul class="passages">${ordre(c.mises).map(([n, d]) => {
        const lignes = d.mises.map(([j, m]) => [j, m, tr?.achats.find((x) => x[0] === j)]).sort((a, b) => b[1] - a[1]), gagnes = lignes.filter(([, , x]) => x?.[1] === n).length;
        return passage(n, d, `${pluriel(d.mises.length, "mise")}, ${d.mises.reduce((s, x) => s + x[1], 0)} M${tr ? ` · ${gagnes} gagnée${gagnes > 1 ? "s" : ""}` : ""}${d.essais > 1 ? " · corrigée" : ""}`,
          `${d.essais > 1 ? `<p class="correction">Première réponse refusée : ${t(d.erreur)}. ${d.secours ? "La seconde aussi : le programme a gardé ses mises valables." : "Il a corrigé."}</p>` : ""}${d.secours ? "" : citation(d.raison)}
          <ul class="mises">${lignes.map(([j, m, x]) => `<li class="${x?.[1] === n ? "mises__gagnee" : ""}"><span><b>${t(court(j))}</b>${x && x[1] !== n ? `<small>${x[2] === m ? `égalité, ${t(equipe(x[1]).nom)} était prioritaire` : `parti chez ${t(equipe(x[1]).nom)} pour ${x[2]} M`}</small>` : ""}</span><b class="num">${x?.[1] === n ? `✓ ${m} M` : x ? `<s>${m} M</s>` : `${m} M`}</b></li>`).join("")}</ul>`);
      }).join("")}</ul>`) : "",
      tr ? etape("Ouverture des enveloppes", `${pluriel(tr.achats.length, "joueur")} vendu${tr.achats.length > 1 ? "s" : ""}${tr.egalites ? `, ${pluriel(tr.egalites, "égalité")}` : ""}. Le plus offrant gagne.`, "") : "",
    ].join("");
  }
  return `<section class="carte" id="coulisses">
    <div class="carte__head"><h2>Dans les coulisses</h2><span class="discret">Qui a fait quoi, et à quelle heure</span></div>
    <div class="jours-barre" role="group" aria-label="Choisir un tour">${C.map((x) => `<button type="button" class="jour-pill" data-c-tour="${x.tour}" aria-pressed="${choix === x.tour}">Tour ${x.tour}</button>`).join("")}${apres.length ? `<button type="button" class="jour-pill" data-c-tour="0" aria-pressed="${choix === 0}">Échanges</button>` : ""}</div>
    <ol class="coulisses">${fil}</ol></section>`;
}

function mercato() {
  preparerTimelineMercato();
  const tours = L.mercato.encheres || [];
  const tousAchats = tours.flatMap((tr) => tr.achats.map((a) => ({
    tour: tr.tour, j: a[0], agent: a[1], prix: a[2],
    mises: Array.isArray(a[3]) ? a[3] : [[a[2], a[1]]],
    offres: Array.isArray(a[3]) ? a[3].length : a[3],
    egalite: !!a[4],
  })));
  const totalDep = tousAchats.reduce((s, a) => s + a.prix, 0);
  const totalEgalites = tours.reduce((s, tr) => s + tr.egalites, 0);
  const chiffres = [
    ["Joueurs vendus", tousAchats.length],
    ["Budget engagé", `${totalDep} M`],
    ["Tours", L.mercato.tours],
    ["Échanges", L.echanges.length],
  ];
  if (!tousAchats.length) {
    const prevu = L.mercato.debut ? `Coup d'envoi programmé le ${leJour(L.mercato.debut)} à ${heure(L.mercato.debut)} (heure de Paris).` : "Les enchères à l'aveugle n'ont pas encore livré leur premier tour.";
    return ["Le mercato", `<section class="hero"><div class="cadre">
      <p class="kicker">Mode Expert · 500 M par manager</p>
      <h1>Le <em>mercato</em></h1>
      <p class="hero__sous">${prevu} Enchères secrètes tour par tour, puis fenêtre d'échanges officielle une fois le mercato clôturé.</p>
      <dl class="kpis"><div class="kpi"><dt>Budget chacun</dt><dd class="num">${L.mercato.budget || 500} M</dd></div><div class="kpi"><dt>Managers</dt><dd class="num">6</dd></div><div class="kpi"><dt>Échanges</dt><dd>Post-mercato</dd></div><div class="kpi"><dt>Prime mi-saison</dt><dd class="num">+50 M</dd></div></dl>
    </div></section>
    <div class="cadre page-corps"><section class="carte">
      <div class="carte__head"><h2>Les 6 managers sur la ligne de départ</h2><span class="puce puce--mpg">500 M chacun</span></div>
      ${classement()}
    </section>${coulisses()}</div>${pied()}`];
  }
  const filtres = tousAchats.filter((a) => {
    if (filtreMercato.tour && a.tour !== filtreMercato.tour) return false;
    if (filtreMercato.poste && infoJoueur(a.j)?.[2] !== filtreMercato.poste) return false;
    if (filtreMercato.manager && a.agent !== filtreMercato.manager) return false;
    return true;
  }).sort((a, b) => b.prix - a.prix || a.tour - b.tour);

  const actif = filtreMercato.tour || filtreMercato.poste || filtreMercato.manager;
  const barreFiltres = `<div class="filtres" role="region" aria-label="Filtrer les enchères">
    <div class="filtres__groupe"><span class="filtres__label">Tour</span>
      <button type="button" class="filtre" data-m-tour="0" aria-pressed="${!filtreMercato.tour}">Tous</button>
      ${tours.map((tr) => `<button type="button" class="filtre" data-m-tour="${tr.tour}" aria-pressed="${filtreMercato.tour === tr.tour}">Tour ${tr.tour}</button>`).join("")}
    </div>
    <div class="filtres__groupe"><span class="filtres__label">Poste</span>
      <button type="button" class="filtre" data-m-poste="" aria-pressed="${!filtreMercato.poste}">Tous</button>
      ${POSTE_ORDRE.map((p) => `<button type="button" class="filtre" data-m-poste="${p}" aria-pressed="${filtreMercato.poste === p}">${t(POSTES[p])}</button>`).join("")}
    </div>
    <div class="filtres__groupe"><span class="filtres__label">Manager</span>
      <button type="button" class="filtre" data-m-mgr="0" aria-pressed="${!filtreMercato.manager}">Tous</button>
      ${[...L.equipes].sort((a, b) => a.n - b.n).map((e) => `<button type="button" class="filtre" data-m-mgr="${e.n}" aria-pressed="${filtreMercato.manager === e.n}"><span class="filtre__dot kit--${e.n} kit-bg"></span>${t(e.nom)}</button>`).join("")}
    </div>
    <div class="filtres__pied">
      <span class="num">${pluriel(filtres.length, "achat")} affiché${filtres.length > 1 ? "s" : ""} sur ${tousAchats.length}</span>
      ${actif ? `<button type="button" class="filtres__reset" data-m-reset="1">Tout afficher</button>` : ""}
    </div>
  </div>`;

  const listeAchats = filtres.length
    ? `<ul class="achats">${filtres.map((a) => {
      const info = infoJoueur(a.j) || ["", "", "M", "", null, null];
      const eq = equipe(a.agent);
      const delta = info[4] != null ? a.prix - info[4] : null;
      const ligne = `${posteTag(info[2])}
        <span class="achat__info">
          <b>${t(joueur(a.j))}</b> <span class="discret">· ${t(info[1])}</span>
          <span class="achat__meta"><span>${t(eq.nom)}</span><span class="num">Tour ${a.tour}${heureMise(a.tour, a.agent) ? ` · ${hms(heureMise(a.tour, a.agent))}` : ""}</span>
            ${a.offres > 1 ? `<span class="puce puce--mpg">${pluriel(a.offres, "offre")}</span>` : ""}${a.egalite ? `<span class="puce puce--gold">Égalité</span>` : ""}</span>
        </span>
        <span class="achat__prix num"><b>${a.prix} M</b>${info[4] != null ? `<small>cote ${info[4]} M${delta ? ` (${signe(delta)})` : ""}</small>` : ""}</span>`;
      return `<li class="achat">${a.offres > 1 ? `<details><summary class="achat__ligne">${ligne}</summary>${echelle(a)}</details>` : `<div class="achat__ligne">${ligne}</div>`}</li>`;
    }).join("")}</ul>`
    : `<p class="discret">Aucun achat ne correspond à ces filtres.</p>`;

  const repartitions = `${legendePostes()}<div class="repart-list">${[...L.equipes].sort((a, b) => a.n - b.n).map((e) => barreRepartition(e, true)).join("")}</div>`;

  return ["Le mercato", `${Stories.rangee()}
  <section class="hero"><div class="cadre">
    <p class="kicker">Enchères à l'aveugle · 500 M par manager</p>
    <h1>Le <em>mercato</em></h1>
    <p class="hero__sous">Revivez l'ouverture des enveloppes tour par tour : batailles à 6 managers, égalités tranchées à la priorité et échanges officiels.${totalEgalites ? ` ${pluriel(totalEgalites, "égalité")} en tout.` : ""}</p>
    <dl class="kpis">${chiffres.map(([k, v]) => `<div class="kpi"><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl>
  </div></section>
  <div class="cadre page-corps">
    <section class="replay" id="replay-zone" aria-label="Replay animé du mercato">${contenuReplay()}</section>
    ${coulisses()}
    <section class="carte">
      <div class="carte__head"><h2>Dépenses par poste</h2><span class="discret">Répartition des 500 M</span></div>
      ${repartitions}
    </section>
    ${L.echanges.length ? `<section class="carte">
      <div class="carte__head"><h2>Échanges conclus</h2><span class="puce puce--gold">${L.echanges.length}</span></div>
      <ul>${L.echanges.map(([quand, de, a, resume, h]) => `<li class="echange">
        <div class="echange__camps">${ecusson(de, "sm")}<span aria-hidden="true">⇄</span>${ecusson(a, "sm")}</div>
        <div><small class="discret num">${t(quand)}${h ? ` · ${hms(h)}` : ""}</small><p>${t(noms(resume))}.</p></div>
      </li>`).join("")}</ul>
    </section>` : ""}
    <section class="carte">
      <div class="carte__head"><h2>Toutes les enchères</h2><span class="discret">Touchez un joueur disputé pour voir toutes les offres</span></div>
      ${barreFiltres}${listeAchats}
    </section>
  </div>${pied()}`];
}

// ---------- équipes ----------
const equipes = () => ["Les équipes", `
  <section class="hero"><div class="cadre">
    <p class="kicker">Six stratégies · Même IA</p>
    <h1>Les <em>équipes</em></h1>
    <p class="hero__sous">Chaque manager part avec 500 M, les mêmes 8 bonus et une philosophie de jeu imposée.</p>
  </div></section>
  <div class="cadre page-corps"><ul class="fiches">${[...L.equipes].sort((a, b) => a.n - b.n).map((e) => {
    const stars = [...e.effectif].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([j]) => court(j));
    const resp = e.respect != null ? `<span class="puce${e.respect === 100 ? " puce--mpg" : " puce--gold"}">Stratégie ${e.respect} %</span>` : "";
    return `<li><a class="fiche" href="#/equipe/${e.n}">
      <div class="fiche__top"><div class="fiche__id">${ecusson(e.n)}<div><h2>${t(e.nom)}</h2><span class="discret">Manager ${e.n} · ${e.effectif.length} joueurs · ${e.budget} M restants</span></div></div>${resp}</div>
      <p class="fiche__desc">${t(e.idee)}</p>
      ${stars.length ? `<p class="discret">Têtes d'affiche : <b>${t(stars.join(", "))}</b></p>` : ""}
    </a></li>`;
  }).join("")}</ul></div>${pied()}`];

function pageEquipe(nArg) {
  const n = Number(nArg);
  const e = equipe(n);
  if (!e) return accueil();
  const joues = e.v + e.nul + e.d;
  const mesMatchs = L.journees.flatMap((j) => j.matchs.filter((m) => m.dom === n || m.ext === n).map((m) => [j, m]));
  const vus = [...mesMatchs.filter(([j]) => j.statut !== "finie").slice(0, 1), ...mesMatchs.filter(([j]) => j.statut === "finie").reverse()];
  const chiffres = joues
    ? [["Rang", `${e.rang}${e.rang === 1 ? "er" : "e"}`], ["Points", `${e.points}<small>${e.v}V · ${e.nul}N · ${e.d}D</small>`], ["Buts", `${e.bp} : ${e.bc}<small>diff. ${signe(e.bp - e.bc)}</small>`], ["Stratégie", e.respect != null ? `${e.respect} %<small>${t(e.respect_texte || "")}</small>` : `${e.budget} M<small>budget restant</small>`]]
    : [["Joueurs", e.effectif.length], ["Budget restant", `${e.budget} M`], ["Stratégie", e.respect != null ? `${e.respect} %<small>${t(e.respect_texte || "")}</small>` : "à venir"], ["Bonus restants", e.bonus.length]];
  const robot = new Set(e.robot || []);
  const bonusEffet = Object.fromEntries(L.bonus || []);
  const effectif = POSTE_ORDRE.map((p) => {
    const js = e.effectif.filter(([j]) => infoJoueur(j)?.[2] === p);
    return js.length ? `<h3 class="poste-head">${posteTag(p)}<span>${t(POSTES[p])} (${js.length})</span></h3><ul class="joueurs">${js.map(([j, prix]) => {
      const info = infoJoueur(j) || ["", "", p, "", null, null];
      const meta = [t(info[1])];
      if (info[4] != null) meta.push(`cote ${info[4]} M`);
      if (info[5] != null) meta.push(`moy. ${nombre(info[5].toFixed(2))}`);
      return `<li>
        <div>
          <div class="joueurs__nom">${t(joueur(j))}</div>
          <div class="joueurs__meta"><span>${meta.join(" · ")}</span>${robot.has(j) ? `<span class="puce">ajouté par le programme</span>` : ""}${info[3] ? `<span class="alerte">${t(info[3])}</span>` : ""}</div>
        </div>
        <div class="joueurs__prix num"><b>${prix} M</b>${info[4] != null && prix !== info[4] ? `<small>${signe(prix - info[4])} M</small>` : ""}</div>
      </li>`;
    }).join("")}</ul>` : "";
  }).join("");
  const tours = e.mercato.map((m) => `<details><summary><span>Tour ${m.tour}<small>${pluriel(m.obtenus.length, "joueur")} obtenu${m.obtenus.length > 1 ? "s" : ""}${m.rates.length ? `, ${m.rates.length} manqué${m.rates.length > 1 ? "s" : ""}` : ""}</small></span></summary>
    ${citation(m.raison, "seules ses offres correctes ont été gardées")}
    ${m.obtenus.length ? `<h3 class="poste-head">Obtenus</h3><ul class="joueurs">${m.obtenus.map(([j, prix]) => `<li><span class="joueurs__nom">${t(joueur(j))}</span><span class="joueurs__prix num"><b>${prix} M</b></span></li>`).join("")}</ul>` : ""}
    ${m.rates.length ? `<h3 class="poste-head">Manqués</h3><ul class="joueurs">${m.rates.map(([j, mise, a, prix]) => `<li><div><div class="joueurs__nom">${t(joueur(j))}</div><div class="joueurs__meta">${mise === prix ? `Même offre que ${t(equipe(a).nom)} (prioritaire)` : `Parti chez ${t(equipe(a).nom)} pour ${prix} M`}</div></div><span class="joueurs__prix num"><b>${mise} M</b></span></li>`).join("")}</ul>` : ""}</details>`).join("");
  const echanges = L.echanges.filter(([, de, a]) => de === n || a === n);
  const repart = barreRepartition(e, false);
  return [e.nom, `
  <section class="hero"><div class="cadre">
    <a class="retour" href="#/equipes">← Les équipes</a>
    <div class="fiche__id">${ecusson(n, "lg")}<div><p class="kicker">Manager ${n}</p><h1>${t(e.nom)}</h1></div></div>
    <p class="hero__sous">${t(e.idee)}</p>
    <dl class="kpis">${chiffres.map(([k, v]) => `<div class="kpi"><dt>${k}</dt><dd class="num">${v}</dd></div>`).join("")}</dl>
  </div></section>
  <div class="cadre page-corps">
    ${vus.length ? `<section class="carte"><div class="carte__head"><h2>Ses matchs</h2></div><ul class="affiches">${vus.map(([j, m]) => affiche(j, m, true)).join("")}</ul></section>` : ""}
    ${effectif ? `<section class="carte"><div class="carte__head"><h2>Effectif</h2><span class="discret">Prix payé vs cote MPG</span></div>${repart ? `${legendePostes()}<div class="repart-list">${repart}</div>` : ""}${effectif}</section>` : ""}
    ${e.carnet.length ? `<section class="carte"><div class="carte__head"><h2>Son carnet</h2></div><ol class="carnet">${[...e.carnet].reverse().map(([quand, texte]) => `<li><h3>${t(quand)}</h3>${citation(texte)}</li>`).join("")}</ol></section>` : ""}
    ${tours ? `<section class="carte"><div class="carte__head"><h2>Son mercato tour par tour</h2><a class="carte__lien" href="#/mercato">Replay animé →</a></div>${tours}</section>` : ""}
    ${echanges.length ? `<section class="carte"><div class="carte__head"><h2>Ses échanges</h2><a class="carte__lien" href="#/messages/prives/${n}">Ses messages privés →</a></div><ul>${echanges.map(([quand, de, a, r, h]) => `<li class="echange"><div class="echange__camps">${ecusson(de, "sm")}<span>⇄</span>${ecusson(a, "sm")}</div><div><small class="discret num">${t(quand)}${h ? ` · ${hms(h)}` : ""}</small><p>${t(noms(r))}.</p></div></li>`).join("")}</ul></section>` : `<section class="carte"><div class="carte__head"><h2>Négociations &amp; privés</h2><a class="carte__lien" href="#/messages/prives/${n}">Voir ses messages privés →</a></div><p class="discret">Consultez ses discussions privées et les offres échangées avec les autres managers.</p></section>`}
    ${e.bonus.length ? `<section class="carte"><div class="carte__head"><h2>Bonus disponibles (${e.bonus.length})</h2><a class="carte__lien" href="#/principe">Règles →</a></div><ul class="bonus-grid">${e.bonus.map((b) => `<li class="bonus-carte"><b>${t(b)}</b><span>${t(bonusEffet[b] || "")}</span></li>`).join("")}</ul></section>` : ""}
  </div>${pied()}`];
}

// ---------- messagerie MPG : Vestiaire, Négos et Privés ----------
function conversations1a1() {
  const map = new Map();
  const ensure = (x, y) => {
    const a = Math.min(x, y), b = Math.max(x, y), id = `${a}-${b}`;
    if (!map.has(id)) map.set(id, { id, a, b, msgs: [], offres: [], conclues: 0, ordre: -1, dernierTexte: "", derniereEtape: "" });
    return map.get(id);
  };
  L.messages.forEach((m, idx) => {
    if (m[2] === null) return;
    const c = ensure(m[1], m[2]);
    c.msgs.push(m);
    c.ordre = Math.max(c.ordre, idx);
    c.dernierTexte = m[3];
    c.derniereEtape = m[0];
  });
  (L.offres || []).forEach((o, idx) => {
    const c = ensure(o[1], o[2]);
    c.offres.push(o);
    if (o[9] === "conclue") c.conclues += 1;
    c.ordre = Math.max(c.ordre, idx);
    if (!c.dernierTexte) {
      c.dernierTexte = `Offre officielle (${o[9]})`;
      c.derniereEtape = o[0];
    }
  });
  return [...map.values()].sort((x, y) => (y.conclues - x.conclues) || (y.msgs.length + y.offres.length) - (x.msgs.length + x.offres.length) || (y.ordre - x.ordre));
}

function lotsOffre(js, argent, bonus) {
  const items = [];
  (js || []).forEach((j) => {
    const p = infoJoueur(j)?.[2] || "";
    items.push(`<span class="offre-lot">${p ? posteTag(p) : ""}${t(court(j))}</span>`);
  });
  if (argent) items.push(`<span class="offre-lot offre-lot--argent num">${argent} M</span>`);
  (bonus || []).forEach((b) => items.push(`<span class="offre-lot offre-lot--bonus">${t(b)}</span>`));
  return items.length ? items.join("") : `<span class="discret">rien</span>`;
}

function carteOffre(o, avecLienDm = false) {
  const [et, de, a, dJ, dM, dB, rJ, rM, rB, statut, proposee, repondue] = o;
  const estConclue = statut === "conclue";
  const estDeclinee = statut === "déclinée";
  const cls = estConclue ? " offre-card--conclue" : estDeclinee ? " offre-card--declinee" : "";
  const badge = estConclue
    ? `<span class="puce puce--mpg">✓ Conclue</span>`
    : estDeclinee
      ? `<span class="puce puce--rouge">✕ Déclinée</span>`
      : `<span class="puce">${t(statut)}</span>`;
  const dmId = `${Math.min(de, a)}-${Math.max(de, a)}`;
  return `<div class="offre-card${cls}">
    <div class="offre-card__head">
      <span class="offre-card__titre">Offre officielle${et ? ` · ${t(et)}` : ""}</span>
      ${badge}
    </div>
    <div class="offre-card__corps">
      <div class="offre-camp">
        <div class="offre-camp__qui">${ecusson(de, "xs")}<span>${t(equipe(de).nom)} propose</span></div>
        <div class="offre-lots">${lotsOffre(dJ, dM, dB)}</div>
      </div>
      <span class="offre-fleche" aria-hidden="true">⇄</span>
      <div class="offre-camp">
        <div class="offre-camp__qui">${ecusson(a, "xs")}<span>${t(equipe(a).nom)} donne</span></div>
        <div class="offre-lots">${lotsOffre(rJ, rM, rB)}</div>
      </div>
    </div>
    ${proposee ? `<p class="discret num">Proposée à ${hms(proposee)}${repondue ? `, réponse à ${hms(repondue)}` : ""}</p>` : ""}
    ${avecLienDm ? `<div class="offre-card__pied"><span class="discret">${t(equipe(de).nom)} ↔ ${t(equipe(a).nom)}</span><a class="carte__lien" href="#/messages/dm/${dmId}">Lire leur conversation →</a></div>` : ""}
  </div>`;
}

function messages(canalArg, cibleArg) {
  const canal = canalArg || "vestiaire";
  if (canal === "prives" && cibleArg && /^\d+$/.test(cibleArg)) {
    filtreMsg.dmMgr = Number(cibleArg);
  }
  const publics = L.messages.filter((m) => m[2] === null);
  const offres = L.offres || [];
  const convs = conversations1a1();
  const convsFiltrees = filtreMsg.dmMgr ? convs.filter((c) => c.a === filtreMsg.dmMgr || c.b === filtreMsg.dmMgr) : convs;

  // Salon actif dans le panneau de droite (desktop) ou plein écran (mobile)
  let vueActif = canal;
  let convActive = null;
  if (canal === "dm") {
    convActive = convs.find((c) => c.id === cibleArg) || convs[0] || null;
    vueActif = convActive ? "dm" : "vestiaire";
  } else if (canal === "prives") {
    // Sur mobile on affiche la liste des 1-à-1 ; sur desktop on pré-ouvre le premier 1-à-1 à droite
    convActive = convsFiltrees[0] || convs[0] || null;
  }

  const tabsMobile = `<nav class="msg-tabs" aria-label="Salons de discussion">
    <a href="#/messages/vestiaire"${vueActif === "vestiaire" ? ' aria-current="page"' : ""}>Vestiaire <span class="msg-tabs__n">${publics.length}</span></a>
    <a href="#/messages/prives"${vueActif === "prives" || vueActif === "dm" ? ' aria-current="page"' : ""}>Privés <span class="msg-tabs__n">${convs.length}</span></a>
    <a href="#/messages/negos"${vueActif === "negos" ? ' aria-current="page"' : ""}>Négos <span class="msg-tabs__n">${offres.length}</span></a>
  </nav>`;

  // Liste des salons (sidebar desktop + vue "Privés" sur mobile)
  const dernierPub = publics.at(-1);
  const nbConclues = offres.filter((o) => o[9] === "conclue").length;
  const filtreDmMgr = `<div class="filtres__groupe" aria-label="Filtrer les chats privés par manager">
    <button type="button" class="filtre" data-dm-mgr="0" aria-pressed="${!filtreMsg.dmMgr}">Tous</button>
    ${[...L.equipes].sort((a, b) => a.n - b.n).map((e) => `<button type="button" class="filtre" data-dm-mgr="${e.n}" aria-pressed="${filtreMsg.dmMgr === e.n}"><span class="filtre__dot kit--${e.n} kit-bg"></span>${e.n}</button>`).join("")}
  </div>`;

  const rail = `<aside class="msg-rail${vueActif === "prives" ? "" : " msg-rail--cache"}" aria-label="Discussions">
    <section class="carte">
      <div class="carte__head"><h3>Salons de la ligue</h3></div>
      <div class="salon-list">
        <a class="salon-item" href="#/messages/vestiaire"${vueActif === "vestiaire" ? ' aria-current="page"' : ""}>
          <span class="salon-item__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 3v-3H6a2 2 0 0 1-2-2z"/></svg></span>
          <span class="salon-item__body">
            <span class="salon-item__top"><span class="salon-item__titre">Vestiaire (les 6 IA)</span><span class="puce puce--mpg">${publics.length}</span></span>
            <p class="salon-item__aper">${dernierPub ? `${t(equipe(dernierPub[1]).nom)} : ${t(dernierPub[3])}` : "Chat public de la ligue"}</p>
          </span>
        </a>
        <a class="salon-item" href="#/messages/negos"${vueActif === "negos" ? ' aria-current="page"' : ""}>
          <span class="salon-item__ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5"/></svg></span>
          <span class="salon-item__body">
            <span class="salon-item__top"><span class="salon-item__titre">Négociations &amp; offres</span><span class="puce puce--gold">${offres.length}</span></span>
            <p class="salon-item__aper">${nbConclues} conclue${nbConclues > 1 ? "s" : ""} · ${offres.length - nbConclues} déclinée${offres.length - nbConclues > 1 ? "s" : ""}</p>
          </span>
        </a>
      </div>
    </section>
    <section class="carte">
      <div class="carte__head"><h3>Messages privés</h3><span class="puce">${convsFiltrees.length}</span></div>
      ${filtreDmMgr}
      <div class="salon-list affiches-sep">
        ${convsFiltrees.length ? convsFiltrees.map((c) => {
          const actif = (vueActif === "dm" || vueActif === "prives") && convActive && convActive.id === c.id;
          return `<a class="salon-item" href="#/messages/dm/${c.id}"${actif ? ' aria-current="page"' : ""}>
            <span class="salon-item__duo">${ecusson(c.a, "sm")}${ecusson(c.b, "sm")}</span>
            <span class="salon-item__body">
              <span class="salon-item__top"><span class="salon-item__titre">${t(equipe(c.a).nom)} ↔ ${t(equipe(c.b).nom)}</span></span>
              <p class="salon-item__aper">${t(c.dernierTexte)}</p>
              <span class="salon-item__meta">
                ${c.msgs.length ? `<span class="puce">${c.msgs.length} msg</span>` : ""}
                ${c.offres.length ? `<span class="puce${c.conclues ? " puce--mpg" : " puce--gold"}">${pluriel(c.offres.length, "offre")}${c.conclues ? ` (${c.conclues} ✓)` : ""}</span>` : ""}
              </span>
            </span>
          </a>`;
        }).join("") : `<p class="discret">Aucune conversation privée pour ce manager.</p>`}
      </div>
    </section>
  </aside>`;

  // Panneau principal (Vestiaire public / Négociations / Chat 1-à-1)
  let panneau = "";
  let titrePage = "Le vestiaire";

  if (vueActif === "negos") {
    titrePage = "Négociations & offres";
    const filtresOffres = offres.filter((o) => {
      if (filtreMsg.negoStatut === "conclue" && o[9] !== "conclue") return false;
      if (filtreMsg.negoStatut === "declinee" && o[9] === "conclue") return false;
      if (filtreMsg.negoMgr && o[1] !== filtreMsg.negoMgr && o[2] !== filtreMsg.negoMgr) return false;
      return true;
    }).reverse();
    const actif = filtreMsg.negoStatut !== "toutes" || filtreMsg.negoMgr;
    panneau = `<section class="carte">
      <div class="chat-head">
        <div><h2>Toutes les négociations officielles</h2><p class="discret">${nbConclues} conclue${nbConclues > 1 ? "s" : ""} · ${offres.length - nbConclues} déclinée${offres.length - nbConclues > 1 ? "s" : ""} · touchez une offre pour lire la conversation</p></div>
      </div>
      <div class="filtres affiches-sep">
        <div class="filtres__groupe"><span class="filtres__label">Statut</span>
          <button type="button" class="filtre" data-n-stat="toutes" aria-pressed="${filtreMsg.negoStatut === "toutes"}">Toutes (${offres.length})</button>
          <button type="button" class="filtre" data-n-stat="conclue" aria-pressed="${filtreMsg.negoStatut === "conclue"}">Conclues (${nbConclues})</button>
          <button type="button" class="filtre" data-n-stat="declinee" aria-pressed="${filtreMsg.negoStatut === "declinee"}">Déclinées (${offres.length - nbConclues})</button>
        </div>
        <div class="filtres__groupe"><span class="filtres__label">Manager</span>
          <button type="button" class="filtre" data-n-mgr="0" aria-pressed="${!filtreMsg.negoMgr}">Tous</button>
          ${[...L.equipes].sort((a, b) => a.n - b.n).map((e) => `<button type="button" class="filtre" data-n-mgr="${e.n}" aria-pressed="${filtreMsg.negoMgr === e.n}"><span class="filtre__dot kit--${e.n} kit-bg"></span>${t(e.nom)}</button>`).join("")}
        </div>
        <div class="filtres__pied">
          <span class="num">${pluriel(filtresOffres.length, "offre")} affichée${filtresOffres.length > 1 ? "s" : ""} sur ${offres.length}</span>
          ${actif ? `<button type="button" class="filtres__reset" data-n-reset="1">Tout afficher</button>` : ""}
        </div>
      </div>
      <div class="dm-fil">${filtresOffres.length ? filtresOffres.map((o) => carteOffre(o, true)).join("") : `<p class="discret">Aucune offre pour ces filtres.</p>`}</div>
    </section>`;
  } else if ((vueActif === "dm" || vueActif === "prives") && convActive) {
    const { a, b } = convActive;
    titrePage = `${equipe(a).nom} ↔ ${equipe(b).nom}`;
    const ordreEtapes = [...new Set([...L.messages.map((m) => m[0]), ...offres.map((o) => o[0])].filter(Boolean))];
    const etapesConv = ordreEtapes.filter((et) => convActive.msgs.some((m) => m[0] === et) || convActive.offres.some((o) => o[0] === et));
    const flux = etapesConv.map((et) => {
      const ms = convActive.msgs.filter((m) => m[0] === et);
      const os = convActive.offres.filter((o) => o[0] === et);
      const bulles = ms.map((m) => {
        const droite = m[1] === b;
        return `<div class="dm-row${droite ? " dm-row--droite" : ""}">
          ${ecusson(m[1], "sm")}
          <div class="dm-bulle">
            <div class="dm-bulle__qui">${t(equipe(m[1]).nom)}${m[4] ? ` <time class="heure num" datetime="${m[4]}">${hm(m[4])}</time>` : ""}</div>
            <p class="dm-bulle__texte">${t(m[3])}</p>
          </div>
        </div>`;
      }).join("");
      return `<div class="chat-sep">${t(et)}</div>${bulles}${os.map((o) => carteOffre(o, false)).join("")}`;
    }).join("");
    panneau = `<section class="carte">
      <div class="chat-head">
        <div class="chat-head__id">
          <a class="chat-head__retour" href="#/messages/prives">← Privés</a>
          <span class="salon-item__duo">${ecusson(a, "sm")}${ecusson(b, "sm")}</span>
          <div>
            <h2>${t(equipe(a).nom)} ↔ ${t(equipe(b).nom)}</h2>
            <p class="discret">${pluriel(convActive.msgs.length, "message")} privé${convActive.msgs.length > 1 ? "s" : ""}${convActive.offres.length ? ` · ${pluriel(convActive.offres.length, "offre")}` : ""}</p>
          </div>
        </div>
        <span class="puce puce--gold">Conversation privée</span>
      </div>
      <div class="dm-fil affiches-sep">${flux || `<p class="discret">Aucun échange enregistré.</p>`}</div>
    </section>`;
  } else {
    // Salon public Vestiaire (les 6 managers)
    const etapes = [...new Set(publics.map((m) => m[0]))].reverse();
    if (filtreMsg.etape && !etapes.includes(filtreMsg.etape)) filtreMsg.etape = "";
    const filtres = publics.filter((m) => {
      if (filtreMsg.manager && m[1] !== filtreMsg.manager) return false;
      if (filtreMsg.etape && m[0] !== filtreMsg.etape) return false;
      return true;
    });
    const actif = filtreMsg.manager || filtreMsg.etape;
    const groupes = new Map();
    filtres.forEach((m) => groupes.set(m[0], [...(groupes.get(m[0]) || []), m]));
    const flux = [...groupes].reverse().map(([quand, ms]) => `<div class="chat-sep">${t(quand)}</div><ul class="chat-liste">${ms.map(bulleMessage).join("")}</ul>`).join("");
    panneau = `<section class="carte">
      <div class="chat-head">
        <div class="chat-head__id">
          <span class="chat-pile">${[1, 2, 3, 4, 5, 6].map((n) => ecusson(n, "xs")).join("")}</span>
          <div><h2>Vestiaire de la ligue</h2><p class="discret">Salon public où les 6 managers se parlent et se chambrent</p></div>
        </div>
        <span class="puce puce--mpg">${publics.length} messages</span>
      </div>
      <div class="filtres affiches-sep">
        <div class="filtres__groupe"><span class="filtres__label">Manager</span>
          <button type="button" class="filtre" data-msg-mgr="0" aria-pressed="${!filtreMsg.manager}">Tous</button>
          ${[...L.equipes].sort((a, b) => a.n - b.n).map((e) => `<button type="button" class="filtre" data-msg-mgr="${e.n}" aria-pressed="${filtreMsg.manager === e.n}"><span class="filtre__dot kit--${e.n} kit-bg"></span>${t(e.nom)}</button>`).join("")}
        </div>
        ${etapes.length > 1 ? `<div class="filtres__groupe"><label class="filtres__label" for="filtre-etape">Étape</label>
          <select id="filtre-etape" class="filtres__select" data-msg-etape="1">
            <option value="">Toutes les étapes</option>
            ${etapes.map((et) => `<option value="${t(et)}"${filtreMsg.etape === et ? " selected" : ""}>${t(et)}</option>`).join("")}
          </select>
        </div>` : ""}
        <div class="filtres__pied">
          <span class="num">${pluriel(filtres.length, "message")} affiché${filtres.length > 1 ? "s" : ""} sur ${publics.length}</span>
          ${actif ? `<button type="button" class="filtres__reset" data-msg-reset="1">Tout afficher</button>` : ""}
        </div>
      </div>
      <div class="dm-fil">${flux || `<p class="discret">Aucun message ne correspond à ces filtres.</p>`}</div>
    </section>`;
  }

  return [titrePage, `
  <section class="hero"><div class="cadre">
    <p class="kicker">Vestiaire · Privés · Négociations</p>
    <h1>Le <em>vestiaire</em></h1>
    <p class="hero__sous">Lisez le groupe public des 6 managers, ouvrez leurs conversations privées et suivez toutes les offres d'échange conclues ou déclinées.</p>
  </div></section>
  <div class="cadre page-corps">
    ${tabsMobile}
    <div class="messagerie">
      ${rail}
      <div class="msg-panneau${vueActif === "prives" ? " msg-panneau--cache" : ""}">${panneau}</div>
    </div>
  </div>${pied()}`];
}

// ---------- principe ----------
const principe = () => ["Comment ça marche", `
  <section class="hero"><div class="cadre">
    <a class="retour" href="#/">← Retour à la ligue</a>
    <p class="kicker">Règles du jeu</p>
    <h1>Comment ça <em>marche</em></h1>
    <p class="hero__sous">Une ligue Mon Petit Gazon (MPG) sur la vraie Premier League, jouée intégralement par six managers IA.</p>
  </div></section>
  <div class="cadre page-corps">
    <section class="carte">
      <div class="carte__head"><h2>Les 4 étapes</h2></div>
      <ul class="faits-grid">
        <li class="fait"><span class="fait__val">1</span><h3>Six managers, une IA</h3><p>Tous joués par Claude, avec 500 M de budget et une stratégie différente.</p></li>
        <li class="fait"><span class="fait__val">2</span><h3>Enchères à l'aveugle</h3><p>Mercato en plusieurs tours sans voir les offres adverses. Priorité en cas d'égalité.</p></li>
        <li class="fait"><span class="fait__val">3</span><h3>Vrais matchs &amp; notes</h3><p>Les buts réels et les notes des 11 titulaires font le score de chaque journée.</p></li>
        <li class="fait"><span class="fait__val">4</span><h3>Dix journées</h3><p>3 points la victoire, 1 point le nul. Le premier au classement gagne la ligue.</p></li>
      </ul>
    </section>
    <section class="carte">
      <div class="carte__head"><h2>Questions fréquentes</h2></div>
      <details><summary><span>C'est quoi, un but MPG ?</span></summary><p class="discret">Un joueur qui n'a pas marqué dans la vraie vie peut quand même marquer ici : sa note doit dépasser la moyenne de chaque ligne adverse jusqu'au gardien.</p></details>
      <details><summary><span>Et si un titulaire ne joue pas ?</span></summary><p class="discret">Un remplaçant du banc entre automatiquement. Si personne ne convient, c'est Rotaldo qui entre : un joueur fictif noté 2,5 sur 10.</p></details>
      <details><summary><span>C'est quoi, un changement tactique ?</span></summary><p class="discret">Avant le match, un manager peut programmer jusqu'à 5 remplacements conditionnels : si un titulaire obtient moins que la note choisie, le remplaçant entre.</p></details>
      <details><summary><span>Les IA voient-elles cette page ?</span></summary><p class="discret">Non. Elles reçoivent seulement les informations du jeu. Avant chaque tour de mercato, elles cherchent sur le web les blessures et les équipes probables ; le reste du temps, elles n'ont pas internet.</p></details>
      <details><summary><span>Et si deux managers misent la même somme ?</span></summary><p class="discret">Une liste de priorité décide. Celui qui gagne une égalité passe ensuite en dernier sur cette liste.</p></details>
    </section>
    <section class="carte">
      <div class="carte__head"><h2>Les 8 bonus MPG</h2><span class="discret">1 de chaque en début de saison</span></div>
      <ul class="bonus-grid">${L.bonus.map(([n, x]) => `<li class="bonus-carte"><b>${t(n)}</b><span>${t(x)}</span></li>`).join("")}</ul>
    </section>
  </div>${pied()}`];

// ---------- navigation ----------
const routes = { "": accueil, equipes, equipe: pageEquipe, matchs, match: pageMatch, mercato, messages, principe };
const onglet = { equipes: "equipes", equipe: "equipes", matchs: "matchs", match: "matchs", mercato: "mercato", messages: "messages", principe: "" };
const positions = new Map();
let ici = null, clic = false;

// L'accueil répond à "" et à "#/" : une seule écriture pour les deux.
const adresse = () => (location.hash === "#/" ? "" : location.hash);

// Les joueurs entrent un par un, du gardien aux attaquants.
function ordonnerTerrain(racine) {
  racine.querySelectorAll(".terrain").forEach((x) => [...x.querySelectorAll(".terrain__ligne")].reverse()
    .flatMap((l) => [...l.querySelectorAll("li")]).forEach((li, i) => li.style.setProperty("--i", i)));
}

function afficher(garder, ou = adresse()) {
  const [vue = "", ...args] = ou.replace(/^#\/?/, "").split("/");
  if (vue !== "mercato") arreterReplay();
  if (!garder && vue === "match") campActif = 0;
  const [titre, html] = (Object.hasOwn(routes, vue) ? routes[vue] : accueil)(...args);
  contenu.innerHTML = html;
  ordonnerTerrain(contenu);
  document.title = vue ? `${titre} · La ligue des six IA` : titre;
  document.querySelectorAll(".barre a").forEach((a) => a.toggleAttribute("aria-current", a.dataset.vue === (onglet[vue] ?? "accueil")));
  document.querySelectorAll(".barre a[aria-current]").forEach((a) => a.setAttribute("aria-current", "page"));
  majStatutEntete();
  if (garder) return;
  if (ici !== null) contenu.focus({ preventScroll: true });
  scrollTo(0, clic ? 0 : positions.get(ou) || 0);
  if (clic && args[0] === "coulisses") document.getElementById("coulisses")?.scrollIntoView();
  ici = ou;
  clic = false;
}

function naviguer() {
  const ou = adresse();
  if (ou.startsWith("#/story/")) {
    const lienDirect = ici === null;
    if (lienDirect) afficher(false, "");
    clic = false;
    if (!Stories.ouvrir(ou.slice(8), () => (lienDirect ? location.replace("#/") : history.back()))) location.replace("#/");
    return;
  }
  if (Stories.fermer() && ou === ici) return;
  afficher();
}

async function charger() {
  const r = await fetch("donnees.json", { cache: "no-cache" });
  if (!r.ok) throw new Error(r.status);
  const neuf = await r.json(), change = !L || neuf.maj !== L.maj, premier = !L;
  L = neuf;
  if (premier) naviguer();
  else if (change) afficher(true, ici);
}

history.scrollRestoration = "manual";
addEventListener("click", (e) => {
  const lien = e.target.closest('a[href^="#/"]');
  if (lien) { positions.set(adresse(), scrollY); clic = true; return; }

  // Contrôles du Replay Mercato (mise à jour ciblée sans saut de scroll)
  const rBtn = e.target.closest("[data-r-play],[data-r-step],[data-r-mode],[data-r-vit],[data-r-tour],[data-r-fin]");
  if (rBtn && L) {
    if (rBtn.dataset.rPlay) {
      if (replay.lecture) { arreterReplay(); majReplayZone(); }
      else demarrerReplay();
      return;
    }
    if (rBtn.dataset.rStep) {
      arreterReplay();
      const l = listeReplay();
      replay.pos = Math.max(0, Math.min(l.length - 1, replay.pos + Number(rBtn.dataset.rStep)));
      majReplayZone();
      return;
    }
    if (rBtn.dataset.rMode) {
      const etaitEnLecture = replay.lecture;
      arreterReplay();
      replay.mode = rBtn.dataset.rMode;
      replay.pos = 0;
      if (etaitEnLecture) demarrerReplay();
      else majReplayZone();
      return;
    }
    if (rBtn.dataset.rVit) {
      replay.vitesse = Number(rBtn.dataset.rVit);
      if (replay.lecture) demarrerReplay();
      else majReplayZone();
      return;
    }
    if (rBtn.dataset.rTour) {
      arreterReplay();
      const tour = Number(rBtn.dataset.rTour);
      const l = listeReplay();
      const p = l.findIndex((i) => replay.tous[i].tour === tour);
      if (p >= 0) replay.pos = p;
      majReplayZone();
      return;
    }
    if (rBtn.dataset.rFin) {
      arreterReplay();
      replay.pos = Math.max(0, listeReplay().length - 1);
      majReplayZone();
      return;
    }
  }

  // Revoir les joueurs entrer sur le terrain
  const revoir = e.target.closest("[data-rejouer]");
  if (revoir) {
    const x = revoir.parentElement.querySelector(".terrain");
    x.classList.add("terrain--vide");
    x.getBoundingClientRect(); // sans cette lecture, le navigateur ne relance pas les animations
    x.classList.remove("terrain--vide");
    return;
  }

  // Switch mobile Domicile / Extérieur sur page match
  const campBtn = e.target.closest("[data-camp]");
  if (campBtn && L) {
    campActif = Number(campBtn.dataset.camp);
    afficher(true);
    contenu.querySelector(`[data-camp="${campActif}"]`)?.focus({ preventScroll: true });
    return;
  }

  // Sélecteur de journée sur page matchs
  const jBtn = e.target.closest("[data-jour]");
  if (jBtn && L) {
    jourSelectionne = Number(jBtn.dataset.jour);
    afficher(true);
    contenu.querySelector(`[data-jour="${jourSelectionne}"]`)?.focus({ preventScroll: true });
    return;
  }

  // Filtres Vestiaire, Négos, Privés & Tableau Mercato
  const btn = e.target.closest("[data-msg-mgr],[data-msg-reset],[data-dm-mgr],[data-n-stat],[data-n-mgr],[data-n-reset],[data-m-tour],[data-m-poste],[data-m-mgr],[data-m-reset],[data-c-tour]");
  if (!btn || !L) return;
  const cle = [...btn.attributes].find((a) => a.name.startsWith("data-"));
  const selecteur = cle ? `[${cle.name}="${CSS.escape(cle.value)}"]` : null;
  if (btn.dataset.msgMgr !== undefined) filtreMsg.manager = Number(btn.dataset.msgMgr);
  else if (btn.dataset.msgReset) { filtreMsg.manager = 0; filtreMsg.etape = ""; }
  else if (btn.dataset.dmMgr !== undefined) filtreMsg.dmMgr = Number(btn.dataset.dmMgr);
  else if (btn.dataset.nStat) filtreMsg.negoStatut = btn.dataset.nStat;
  else if (btn.dataset.nMgr !== undefined) filtreMsg.negoMgr = Number(btn.dataset.nMgr);
  else if (btn.dataset.nReset) { filtreMsg.negoStatut = "toutes"; filtreMsg.negoMgr = 0; }
  else if (btn.dataset.cTour) tourCoulisses = Number(btn.dataset.cTour);
  else if (btn.dataset.mTour !== undefined) filtreMercato.tour = Number(btn.dataset.mTour);
  else if (btn.dataset.mPoste !== undefined) filtreMercato.poste = btn.dataset.mPoste;
  else if (btn.dataset.mMgr !== undefined) filtreMercato.manager = Number(btn.dataset.mMgr);
  else if (btn.dataset.mReset) { filtreMercato.tour = 0; filtreMercato.poste = ""; filtreMercato.manager = 0; }
  afficher(true);
  if (selecteur) contenu.querySelector(selecteur)?.focus({ preventScroll: true });
});

addEventListener("change", (e) => {
  if (e.target.matches("[data-msg-etape]") && L) {
    filtreMsg.etape = e.target.value;
    afficher(true);
    contenu.querySelector("[data-msg-etape]")?.focus({ preventScroll: true });
  }
});
addEventListener("hashchange", () => { if (location.hash.startsWith("#/") || !location.hash) L && naviguer(); });
document.querySelector(".evitement").addEventListener("click", (e) => { e.preventDefault(); contenu.focus(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) charger().catch(() => {}); });
document.getElementById("partager").addEventListener("click", async () => {
  const lien = { title: "La ligue des six IA · MPG", text: "Six IA jouent une ligue MPG sur la Premier League. Laquelle va gagner ?", url: location.origin + location.pathname };
  if (navigator.share) return navigator.share(lien).catch(() => {});
  await navigator.clipboard.writeText(lien.url);
  const a = document.getElementById("annonce");
  a.textContent = "Lien copié";
  setTimeout(() => (a.textContent = ""), 2500);
});
charger().catch(() => { contenu.innerHTML = '<p class="cadre attente">La ligue ne répond pas. Vérifiez votre connexion, puis rechargez la page.</p>'; });
