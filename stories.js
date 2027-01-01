"use strict";

// Stories façon MPG : une rangée de cercles, puis des écrans plein format qui avancent seuls.
// Toucher change d'écran (à gauche : retour), garder appuyé met en pause, glisser change de story, glisser vers le bas ferme.
const Stories = (() => {
  const CLE = "stories-vues";
  let ouverte = null;

  // ---------- déjà vues ou non ----------
  const vues = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch { return {}; } };
  const retenir = (s) => { try { localStorage.setItem(CLE, JSON.stringify({ ...vues(), [s.id]: s.h })); } catch { /* navigation privée : rien n'est retenu */ } };

  // ---------- morceaux d'écran ----------
  const ICONES = {
    mercato: '<path d="M4.5 8.5h13m0 0L14 5m3.5 3.5L14 12M19.5 15.5h-13m0 0L10 12m-3.5 3.5L10 19"/>', rejouer: '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>', lire: '<path d="M8 5l11 7-11 7z"/>', fermer: '<path d="M6 6l12 12M18 6 6 18"/>', gauche: '<path d="M15 5l-7 7 7 7"/>', droite: '<path d="M9 5l7 7-7 7"/>',
  };
  const icone = (nom) => `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom]}</svg>`;

  // club : maillot, manches ou rayures, rayé
  const CLUBS = {
    "Arsenal": ["#e30613", "#ffffff"], "Aston Villa": ["#7b1e3f", "#9cc9ea"], "Bournemouth": ["#d71920", "#111111", 1], "Brentford": ["#e30613", "#ffffff", 1],
    "Brighton": ["#0057b8", "#ffffff", 1], "Chelsea": ["#0a3d91", "#0a3d91"], "Coventry": ["#7ec8ee", "#12306b"], "Crystal Palace": ["#1b458f", "#c4122e", 1],
    "Everton": ["#0b3fa8", "#ffffff"], "Fulham": ["#ffffff", "#111111"], "Hull": ["#f5a21b", "#111111"], "Ipswich": ["#0a4ea3", "#ffffff"],
    "Leeds": ["#ffffff", "#1d428a"], "Liverpool": ["#c8102e", "#c8102e"], "Manchester City": ["#6cabdd", "#ffffff"], "Manchester United": ["#da291c", "#111111"],
    "Newcastle": ["#1a1a1a", "#ffffff", 1], "Nottingham Forest": ["#dd0000", "#ffffff"], "Sunderland": ["#e2231a", "#ffffff", 1], "Tottenham": ["#ffffff", "#132257"],
  };
  function maillotClub(club) {
    const [corps, accent, raye] = CLUBS[club] || ["#8f9299", "#696d77"];
    return `<svg class="s-maillot" viewBox="0 0 48 44" aria-hidden="true">
      <path fill="${corps}" d="M14 5 5 11l4 9 6-3v22h18V17l6 3 4-9-9-6c-2 3.5-5 5-10 5s-8-1.5-10-5z"/>
      <path fill="${accent}" d="${raye ? "M18 9h3v30h-3zM27 9h3v30h-3z" : "M14 5 5 11l4 9 6-3V6zM34 5l9 6-4 9-6-3V6z"}"/>
      <path fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.2" stroke-linejoin="round" d="M14 5 5 11l4 9 6-3v22h18V17l6 3 4-9-9-6c-2 3.5-5 5-10 5s-8-1.5-10-5z"/></svg>`;
  }

  const titre = (sur, texte) => `<p class="s-sur s-anim">${sur}</p><h2 class="s-titre s-anim">${texte}</h2>`;
  const chiffres = (l) => `<dl class="s-chiffres">${l.map(([k, v, unite = ""]) => `<div class="s-anim"><dt>${k}</dt><dd class="num" data-compte="${v}" data-unite="${unite}">${v}${unite}</dd></div>`).join("")}</dl>`;
  const lien = (href, texte) => `<a class="btn btn--clair s-anim" href="${href}">${texte}</a>`;
  // La citation s'écrit mot à mot ; les lecteurs d'écran la reçoivent d'un bloc.
  const citation = (texte) => `<blockquote class="s-citation s-anim"><span class="sr">${t(texte)}</span><span aria-hidden="true">${String(texte).split(/\s+/).map((m) => `<span class="s-mot">${t(m)}</span>`).join(" ")}</span></blockquote>`;
  const lecture = (texte) => Math.min(15000, 6000 + 45 * String(texte).length);

  // Une carte par joueur, comme dans les stories du mercato : prix payé, ou mise barrée si le joueur est parti ailleurs.
  const carte = ({ j, prix, qui, heure, perdu }) => `<li class="s-carte s-anim${perdu ? " s-carte--perdu" : ""}">
    <span class="s-carte__prix num">${prix} M</span>
    <span class="s-carte__mise num">${perdu ? `<s>${perdu} M</s>` : "Adjugé"}</span>
    ${maillotClub(infoJoueur(j)[1])}<b>${t(court(j))}</b><small>${t(infoJoueur(j)[1])}</small>
    <span class="s-carte__qui">${ecusson(qui, "xs")}${t(equipe(qui).nom)}</span>${heure ? `<small class="num">${hms(heure)}</small>` : ""}</li>`;
  const cartes = (l) => `<ul class="s-cartes">${l.map(carte).join("")}</ul>`;

  // ---------- le mercato ----------
  const tousLesAchats = () => (L.mercato.encheres || []).flatMap((x) => x.achats.map(([j, qui, prix, mises, egalite]) => ({ tour: x.tour, j, qui, prix, mises, egalite, heure: heureMise(x.tour, qui) })));

  function bataille({ tour, j, qui, prix, mises, egalite }, sur) {
    const n = mises.length, rangees = [...mises].sort((x, y) => (y[1] === qui) - (x[1] === qui) || y[0] - x[0]);
    return { fond: "nuit", duree: 7000 + 700 * n, html: `${titre(sur, t(joueur(j)))}
      <p class="s-texte s-anim">${n} managers ont misé sur lui au tour ${tour}.</p>
      <ol class="s-echelle">${rangees.map(([m, a], i) => `<li class="s-anim s-offre${a === qui ? " s-offre--gagne" : ""}" data-i="${3 + 2 * (n - i)}">${ecusson(a, "sm")}<span><b>${t(equipe(a).nom)}</b><small class="num">${heureMise(tour, a) ? hms(heureMise(tour, a)) : ""}</small></span>
        <strong class="num">${a === qui ? `${m} M` : `<s>${m} M</s>`}</strong></li>`).join("")}</ol>
      <p class="s-tampon s-anim" data-i="${5 + 2 * n}">Adjugé ${prix} M</p>
      ${egalite ? `<p class="s-texte s-anim" data-i="${6 + 2 * n}">Même mise en tête : ${t(equipe(qui).nom)} l'emporte, il avait la priorité.</p>` : ""}` };
  }

  function storyMercato() {
    const A = tousLesAchats(), M = L.mercato, C = M.coulisses, heures = C.flatMap((c) => Object.values(c.mises).map((x) => x.h)).filter(Boolean).sort();
    const debut = C.flatMap((c) => Object.values(c.recherche).concat(Object.values(c.chat)).map((x) => x.h)).filter(Boolean).sort()[0];
    const ecrans = [{ fond: "marque", html: `${titre(debut ? leJour(debut) : "Saison 2026-2027", "Le mercato")}
      <p class="s-texte s-anim">500 M chacun, des offres secrètes, et le plus offrant l'emporte.</p>
      ${chiffres([[M.tours > 1 ? "tours" : "tour", M.tours], ["joueurs vendus", A.length], ["égalités", A.filter((x) => x.egalite).length]])}
      ${debut && heures.length ? `<p class="s-texte s-anim">De ${heure(debut)} à ${heure(heures.at(-1))}</p>` : ""}` }];
    ecrans.push({ fond: "nuit", html: `${titre("Tous tours confondus", "Les 3 plus gros achats")}${cartes([...A].sort((x, y) => y.prix - x.prix).slice(0, 3))}` });
    [...A].filter((x) => x.mises.length > 2).sort((x, y) => y.mises.length - x.mises.length || y.prix - x.prix).slice(0, 2).forEach((x, i) => ecrans.push(bataille(x, i ? "L'autre bataille" : "La plus grosse bataille")));
    const serres = A.filter((x) => x.mises.length > 1 && x.mises[0][0] - x.mises[1][0] < 5).sort((x, y) => (x.mises[0][0] - x.mises[1][0]) - (y.mises[0][0] - y.mises[1][0]) || y.prix - x.prix).slice(0, 4);
    if (serres.length) ecrans.push({ fond: "nuit", html: `${titre("Moins de 5 M d'écart", "À un cheveu")}<ul class="s-duels">${serres.map((x) => {
      const [m2, a2] = x.mises.find(([, a]) => a !== x.qui);
      return `<li class="s-anim">${maillotClub(infoJoueur(x.j)[1])}<span><b>${t(court(x.j))}</b><small>${m2 === x.prix ? "égalité, départagée à la priorité" : `${x.prix - m2} M d'écart`}</small></span>
        <span class="s-duels__mises num">${ecusson(x.qui, "xs")}<strong>${x.prix} M</strong>${ecusson(a2, "xs")}<s>${m2} M</s></span></li>`;
    }).join("")}</ul>` });
    const vitesse = L.equipes.map((e) => ({ e, d: C.map((c) => c.mises[e.n]?.d).filter(Boolean), corr: C.filter((c) => c.mises[e.n]?.essais > 1).length })).filter((x) => x.d.length)
      .map((x) => ({ ...x, moy: Math.round(x.d.reduce((s, v) => s + v, 0) / x.d.length) })).sort((x, y) => x.moy - y.moy);
    if (vitesse.length > 3) ecrans.push({ fond: "nuit", html: `${titre("En moyenne par tour", "Qui dégaine le plus vite ?")}<ol class="s-course">${vitesse.map((x) => `<li class="s-anim">${ecusson(x.e.n, "sm")}<span><b>${t(x.e.nom)}</b>
      <svg class="s-barre" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="${Math.max(6, Math.round((100 * x.moy) / vitesse.at(-1).moy))}" height="6"/></svg></span>
      <strong class="num">${duree(x.moy)}</strong>${x.corr ? `<small>${pluriel(x.corr, "mise")} à corriger</small>` : ""}</li>`).join("")}</ol>` });
    if (L.echanges.length) ecrans.push({ fond: "nuit", html: `${titre("Après les enchères", pluriel(L.echanges.length, "échange"))}<ul class="s-liste">${L.echanges.slice(0, 5).map(([, de, a, resume, h]) => `<li class="s-anim"><span class="s-duo">${ecusson(de, "sm")}${ecusson(a, "sm")}</span><span>${t(noms(resume))}${h ? `<small class="num">${hms(h)}</small>` : ""}</span></li>`).join("")}</ul>` });
    ecrans.push({ fond: "marque", html: `${titre("Bilan", "Ce qu'il leur reste")}<ul class="s-grille">${[...L.equipes].sort((x, y) => y.budget - x.budget).map((e) => `<li class="s-anim">${ecusson(e.n, "sm")}<b>${t(e.nom)}</b><strong class="num">${e.budget} M</strong><small>${pluriel(e.effectif.length, "joueur")}</small></li>`).join("")}</ul>
      ${lien("#/mercato/coulisses", "Voir les coulisses")}` });
    return { id: "mercato", titre: "Mercato", sous: "La ligue des six IA", h: `${heures.at(-1)}-${L.echanges.length}`, image: icone("mercato"), classe: "marque", ecrans };
  }

  // ---------- un manager ----------
  function storyManager(e) {
    const n = e.n, A = tousLesAchats(), C = L.mercato.coulisses, joue = e.v + e.nul + e.d;
    const dep = (e.depenses || []).reduce((s, v) => s + v, 0);
    const ecrans = [{ fond: "equipe", html: `<div class="s-anim">${ecusson(n, "xl")}</div>${titre(`Manager ${n}`, t(e.nom))}<p class="s-texte s-anim">${t(e.idee)}</p>
      ${chiffres(joue ? [["au classement", e.rang, e.rang === 1 ? "er" : "e"], [e.points > 1 ? "points" : "point", e.points], ["buts", e.bp]] : [["joueurs", e.effectif.length], ["dépensés", dep, " M"], ["restants", e.budget, " M"]])}` }];
    const rech = C.filter((c) => c.recherche[n]?.requetes.length).map((c) => ({ tour: c.tour, ...c.recherche[n] }));
    if (rech.length) ecrans.push({ fond: "nuit", html: `${titre("Avant de miser", `${pluriel(rech.reduce((s, x) => s + x.requetes.length, 0), "recherche")} sur le web`)}
      <p class="s-texte s-anim">Blessures, équipes probables, rumeurs de transfert : il se renseigne avant chaque tour.</p>
      <ul class="s-recherches">${rech.slice(0, 4).map((x) => `<li class="s-anim"><small class="num">Tour ${x.tour}${x.h ? ` · ${hms(x.h)}` : ""}</small><q lang="${/\b(le|la|les|des|du)\b/i.test(x.requetes[0]) ? "fr" : "en"}">${t(x.requetes[0])}</q></li>`).join("")}</ul>` });
    const gros = A.filter((x) => x.qui === n).sort((x, y) => y.prix - x.prix).slice(0, 3);
    if (gros.length) ecrans.push({ fond: "nuit", html: `${titre(t(e.nom), "Ses 3 plus gros achats")}${cartes(gros)}` });
    const loups = A.filter((x) => x.qui !== n).map((x) => ({ ...x, perdu: x.mises.find(([, a]) => a === n)?.[0] })).filter((x) => x.perdu).sort((x, y) => y.perdu - x.perdu).slice(0, 3);
    if (loups.length) ecrans.push({ fond: "nuit", html: `${titre("Partis chez un autre", `${loups.length > 1 ? `Ses ${loups.length} plus gros loups` : "Son plus gros loup"}`)}${cartes(loups)}` });
    C.forEach((c) => {
      const m = c.mises[n], tr = (L.mercato.encheres || []).find((x) => x.tour === c.tour);
      if (!m || !tr || !m.mises.length) return;
      const lignes = m.mises.map(([j, mise]) => ({ j, mise, ok: tr.achats.some((x) => x[0] === j && x[1] === n) })).sort((x, y) => y.mise - x.mise);
      ecrans.push({ fond: "nuit", duree: lecture(m.raison), html: `${titre(`Tour ${c.tour}`, `${pluriel(lignes.length, "mise")}, ${lignes.filter((x) => x.ok).length} gagnée${lignes.filter((x) => x.ok).length > 1 ? "s" : ""}`)}
        <p class="s-quand s-anim num">${quandTexte(m)}</p>
        <ul class="s-mises">${lignes.slice(0, 5).map((x) => `<li class="s-anim${x.ok ? " s-ok" : ""}"><b>${t(court(x.j))}</b><strong class="num">${x.ok ? `${x.mise} M` : `<s>${x.mise} M</s>`}</strong></li>`).join("")}</ul>
        ${lignes.length > 5 ? `<p class="s-petit s-anim">et ${pluriel(lignes.length - 5, "autre")}</p>` : ""}${m.raison && !m.secours ? citation(m.raison) : ""}` });
    });
    const j = [...L.journees].reverse().find((x) => x.matchs.some((m) => m.compos?.[n]));
    if (j) {
      const m = j.matchs.find((x) => x.compos?.[n]), c = m.compos[n], adv = m.dom === n ? m.ext : m.dom, d = j.decisions[n];
      ecrans.push({ fond: "pelouse", duree: 10000, html: `${titre(`Journée ${j.jour} · contre ${t(equipe(adv).nom)}`, `Sa compo en ${t(c.dispositif)}`)}<div class="s-anim s-terrain">${terrain(c, n)}</div>` });
      ecrans.push({ fond: "nuit", duree: lecture(c.raison), html: `${titre(`Journée ${j.jour}`, "Pourquoi ces choix")}<p class="s-quand s-anim num">${quandTexte(d)}</p>
        <dl class="s-choix"><div class="s-anim"><dt>Capitaine</dt><dd>${t(court(c.capitaine))}</dd></div><div class="s-anim"><dt>Bonus</dt><dd>${c.bonus ? t(c.bonus[0]) + (c.cible != null ? `, ${t(court(c.cible))}` : "") : "aucun"}</dd></div><div class="s-anim"><dt>Son pronostic</dt><dd class="num">${t(c.prevu === "?" ? "aucun" : c.prevu)}</dd></div></dl>
        ${c.raison ? citation(c.raison) : ""}${lien(`#/match/${j.jour}/${m.dom}`, "Voir le match")}` });
    } else ecrans.at(-1).html += lien(`#/equipe/${n}`, "Voir son équipe");
    const derniere = C.map((c) => c.mises[n]?.h).filter(Boolean).sort().at(-1);
    return { id: `equipe-${n}`, titre: e.nom, sous: `Manager ${n}`, h: `${derniere}-${j?.decisions[n]?.h}-${joue}`, image: maillotTerrain(n, "", false), kit: n, ecrans };
  }

  // ---------- une journée ----------
  // Le classement après chaque journée, pour montrer qui monte et qui descend.
  function rangsAvant(jour) {
    const s = Object.fromEntries(L.equipes.map((e) => [e.n, [0, 0, 0]]));
    L.journees.filter((j) => j.jour < jour && j.statut === "finie").forEach((j) => j.matchs.forEach((m) => [[m.dom, ...m.score], [m.ext, m.score[1], m.score[0]]].forEach(([n, bp, bc]) => {
      s[n][0] += bp > bc ? 3 : bp === bc ? 1 : 0; s[n][1] += bp - bc; s[n][2] += bp;
    })));
    return Object.keys(s).map(Number).sort((a, b) => s[b][0] - s[a][0] || s[b][1] - s[a][1] || s[b][2] - s[a][2] || a - b);
  }
  const camp = (n, c) => `<div class="s-camp">${ecusson(n, "lg")}<b>${t(equipe(n).nom)}</b>${c ? `<span class="puce puce--sombre">${t(c.dispositif)}</span><small>Capitaine<br>${t(court(c.capitaine))}</small>` : ""}</div>`;
  const score = (m) => `<span class="s-score num"><span data-compte="${m.score[0]}">${m.score[0]}</span><i>–</i><span data-compte="${m.score[1]}">${m.score[1]}</span></span>`;
  const bonusJoues = (m) => [m.dom, m.ext].map((n) => [n, m.compos[n].bonus]).filter(([, b]) => b).map(([n, b]) => `<li class="s-anim">${ecusson(n, "xs")}<span><b>${t(b[0])}</b><small>${t(b[1])}</small></span></li>`).join("");

  function storyJournee(j) {
    const finie = j.statut === "finie", D = Object.entries(j.decisions).filter(([, d]) => d.h).sort((a, b) => a[1].h.localeCompare(b[1].h)), ecrans = [];
    if (finie) {
      ecrans.push({ fond: "marque", html: `${titre(periode(j.debut, j.fin), `Journée ${j.jour}, les résultats`)}<ul class="s-resultats">${j.matchs.map((m) => `<li class="s-anim">${ecusson(m.dom, "sm")}<b>${t(equipe(m.dom).nom)}</b>${score(m)}<b>${t(equipe(m.ext).nom)}</b>${ecusson(m.ext, "sm")}</li>`).join("")}</ul>` });
      j.matchs.forEach((m) => {
        const tous = [m.dom, m.ext].flatMap((n) => m.compos[n].onze.map(([x, , note]) => ({ x, note, n }))).filter((x) => x.x !== null).sort((a, b) => b.note - a.note)[0];
        const buteurs = [m.dom, m.ext].flatMap((n) => [...m.compos[n].buteurs.map(([x, k]) => `${court(x)}${k > 1 ? ` (${k})` : ""}`), ...m.compos[n].mpg.map((x) => `${court(x)} (MPG)`)]);
        ecrans.push({ fond: "pelouse", html: `<p class="s-sur s-anim">Journée ${j.jour}</p><div class="s-face s-anim">${camp(m.dom)}${score(m)}${camp(m.ext)}</div>
          ${buteurs.length ? `<p class="s-texte s-anim"><b>Buteurs :</b> ${t(buteurs.join(", "))}</p>` : ""}
          ${tous ? `<p class="s-texte s-anim"><b>Meilleure note :</b> ${t(court(tous.x))}, ${nombre(tous.note)}</p>` : ""}<ul class="s-liste">${bonusJoues(m)}</ul>${lien(`#/match/${j.jour}/${m.dom}`, "Voir le match")}` });
      });
      const claque = [...j.matchs].sort((a, b) => Math.abs(b.score[0] - b.score[1]) - Math.abs(a.score[0] - a.score[1]))[0], ecart = Math.abs(claque.score[0] - claque.score[1]);
      if (ecart > 1) {
        const [g, p] = claque.score[0] > claque.score[1] ? [claque.dom, claque.ext] : [claque.ext, claque.dom];
        ecrans.push({ fond: "nuit", html: `${titre(`Journée ${j.jour}`, "La plus grosse claque")}<div class="s-anim">${ecusson(p, "xl")}</div><p class="s-texte s-anim"><b>${t(equipe(p).nom)}</b> prend ${ecart} buts d'écart contre <b>${t(equipe(g).nom)}</b>.</p>` });
      }
      if (j === [...L.journees].reverse().find((x) => x.statut === "finie")) {
        const avant = L.journees[0] === j ? null : rangsAvant(j.jour);
        ecrans.push({ fond: "nuit", html: `${titre(`Après la journée ${j.jour}`, "Le classement")}<ol class="s-course">${[...L.equipes].sort((a, b) => a.rang - b.rang).map((e) => {
          const saut = avant ? avant.indexOf(e.n) + 1 - e.rang : 0;
          return `<li class="s-anim"><strong class="num">${e.rang}</strong>${ecusson(e.n, "sm")}<span><b>${t(e.nom)}</b></span>${saut ? `<small class="${saut > 0 ? "s-monte" : "s-descend"}">${saut > 0 ? "+" : "−"}${Math.abs(saut)} place${Math.abs(saut) > 1 ? "s" : ""}</small>` : ""}<strong class="num">${e.points} pts</strong></li>`;
        }).join("")}</ol>${lien("#/", "Voir la ligue")}` });
      }
    } else {
      ecrans.push({ fond: "marque", html: `${titre(periode(j.debut, j.fin), `Journée ${j.jour}`)}<p class="s-texte s-anim">Les six compos sont prêtes. ${passe(j.debut) ? `Résultats attendus le ${leJour(j.resultats)}.` : `Premier match ${leJour(j.debut)} à ${heure(j.debut)}.`}</p>` });
      j.matchs.forEach((m) => ecrans.push({ fond: "pelouse", duree: 10000, html: `<p class="s-sur s-anim">Journée ${j.jour}</p><div class="s-face s-anim">${camp(m.dom, m.compos[m.dom])}<span class="s-vs">contre</span>${camp(m.ext, m.compos[m.ext])}</div>
        <ul class="s-liste">${bonusJoues(m)}</ul><p class="s-texte s-anim"><b>Leurs pronostics :</b> ${[m.dom, m.ext].map((n) => `${t(equipe(n).nom)} dit ${t(m.compos[n].prevu)}`).join(", ")}.</p>${lien(`#/match/${j.jour}/${m.dom}`, "Voir les deux compos")}` }));
      if (D.length > 1) ecrans.push({ fond: "nuit", html: `${titre(leJour(D[0][1].h), "Qui a rendu sa compo en premier ?")}<ol class="s-course">${D.map(([n, d]) => `<li class="s-anim">${ecusson(+n, "sm")}<span><b>${t(equipe(+n).nom)}</b>${d.d ? `<small>environ ${duree(d.d)} de réflexion</small>` : ""}</span><strong class="num">${hms(d.h)}</strong></li>`).join("")}</ol>` });
    }
    return { id: `journee-${j.jour}`, titre: `Journée ${j.jour}`, sous: finie ? "Les résultats" : "Les compos", h: `${j.statut}-${D.at(-1)?.[1].h}`, image: `<b class="story-rond__jour">J${j.jour}</b>`, classe: "marque", ecrans };
  }

  function liste() {
    const j = [...L.journees].reverse().find((x) => x.statut !== "avenir"), s = [];
    if (j) s.push(storyJournee(j));
    if (tousLesAchats().length) s.push(storyMercato(), ...[...L.equipes].sort((a, b) => a.n - b.n).filter((e) => e.effectif.length).map(storyManager));
    const v = vues(), vue = (x) => v[x.id] === x.h;
    return [...s.filter((x) => !vue(x)), ...s.filter(vue).map((x) => ({ ...x, vue: true }))];
  }

  const rangee = () => {
    const s = liste();
    return s.length ? `<nav class="stories" aria-label="Stories"><ul class="stories__rangee">${s.map((x) => `<li><a class="story-rond${x.vue ? " story-rond--vue" : ""}" href="#/story/${x.id}">
      <span class="story-rond__anneau"><span class="story-rond__image${x.classe ? ` story-rond__image--${x.classe}` : ""}">${x.image}${x.vue ? `<span class="story-rond__voile">${icone("rejouer")}</span>` : ""}</span></span>
      <span class="story-rond__nom">${t(x.titre)}</span>${x.vue ? '<span class="sr">, déjà vue</span>' : ""}</a></li>`).join("")}</ul></nav>` : "";
  };

  // ---------- le lecteur ----------
  function compter(x) {
    const fin = +x.dataset.compte, unite = x.dataset.unite || "", debut = performance.now();
    const pas = (h) => {
      const k = Math.min(1, (h - debut) / 1100);
      x.textContent = Math.round(fin * (1 - (1 - k) ** 3)) + unite;
      if (k < 1 && x.isConnected) requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }

  // surFermeture : ce que fait la page quand le lecteur se ferme tout seul ou à la demande.
  function ouvrir(id, surFermeture) {
    const stories = liste();
    let s = stories.findIndex((x) => x.id === id), e = 0, geste = null;
    if (s < 0) return false;
    fermer();
    let sorti = false;
    const sortir = () => { if (!sorti) { sorti = true; surFermeture(); } };
    const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const racine = document.createElement("div");
    racine.className = "story";
    racine.tabIndex = -1;
    racine.setAttribute("role", "dialog");
    racine.setAttribute("aria-modal", "true");
    racine.innerHTML = `<button class="story__fleche" type="button" data-pas="-1" aria-label="Écran précédent">${icone("gauche")}</button>
      <div class="story__cadre"><div class="story__barres" aria-hidden="true"></div>
        <div class="story__tete"><span class="story__image"></span><p class="story__qui"><b></b><small></small></p>
          ${calme ? "" : `<button class="story__bouton" type="button" data-pause aria-label="Mettre en pause">${icone("pause")}${icone("lire")}</button>`}<button class="story__bouton" type="button" data-fermer aria-label="Fermer">${icone("fermer")}</button></div>
        <div class="story__scene" aria-live="polite"></div></div>
      <button class="story__fleche" type="button" data-pas="1" aria-label="Écran suivant">${icone("droite")}</button>`;
    const $ = (q) => racine.querySelector(q), cadre = $(".story__cadre"), scene = $(".story__scene"), barres = $(".story__barres");
    const pause = (oui) => racine.classList.toggle("story--pause", oui);

    function montrer() {
      const st = stories[s], ec = st.ecrans[e];
      racine.setAttribute("aria-label", `Story : ${st.titre}`);
      $(".story__image").innerHTML = st.image;
      $(".story__image").className = `story__image${st.classe ? ` story-rond__image--${st.classe}` : ""}`;
      $(".story__qui b").textContent = st.titre;
      $(".story__qui small").textContent = st.sous;
      cadre.className = `story__cadre story__cadre--${ec.fond}${st.kit ? ` kit--${st.kit}` : ""}`;
      barres.innerHTML = st.ecrans.map((_, i) => `<i${i < e ? ' class="pleine"' : i === e ? ' class="active"' : ""}><b></b></i>`).join("");
      barres.children[e].style.setProperty("--duree", `${ec.duree || 9000}ms`);
      barres.children[e].addEventListener("animationend", () => avancer(1));
      scene.innerHTML = ec.html;
      scene.scrollTop = 0;
      [...scene.querySelectorAll(".s-anim")].forEach((x, i) => x.style.setProperty("--i", x.dataset.i || i));
      [...scene.querySelectorAll(".s-mot")].forEach((x, i) => x.style.setProperty("--m", i));
      ordonnerTerrain(scene);
      if (!calme) scene.querySelectorAll("[data-compte]").forEach(compter);
      if (e === st.ecrans.length - 1) retenir(st);
    }
    function avancer(pas) {
      if (e + pas >= 0 && e + pas < stories[s].ecrans.length) e += pas;
      else if (pas < 0 && s === 0) e = 0;
      else return changer(pas);
      montrer();
    }
    function changer(pas) {
      if (s + pas >= stories.length) return sortir();
      if (s + pas >= 0) { s += pas; e = 0; }
      montrer();
    }

    // L'écran change dès que le doigt se lève, et le clic qui suit peut tomber sur un lien apparu dessous :
    // un clic ne compte que s'il a commencé sur le même élément (au clavier, detail vaut 0).
    let appuye = null;
    racine.addEventListener("pointerdown", (ev) => { appuye = ev.target; }, true);
    racine.addEventListener("click", (ev) => {
      const a = ev.target.closest("a[href]"), b = ev.target.closest("button"), voulu = a || b;
      if (a) ev.preventDefault();
      if (voulu ? ev.detail && !voulu.contains(appuye) : appuye !== racine) return;
      if (a) location.replace(a.getAttribute("href"));  // « retour » ramène à la page, pas à la story
      else if (!b || "fermer" in b.dataset) sortir();
      else if (b.dataset.pas) avancer(+b.dataset.pas);
      else { pause(); b.setAttribute("aria-label", racine.classList.contains("story--pause") ? "Reprendre" : "Mettre en pause"); }
    });
    // Sur le document : dans Safari, la tabulation peut faire sortir le focus du lecteur.
    const touches = (ev) => {
      if (ev.key === "Escape") sortir();
      else if (ev.key === "ArrowRight") avancer(1);
      else if (ev.key === "ArrowLeft") avancer(-1);
      else if (ev.key === " " && !ev.target.closest("button,a")) { ev.preventDefault(); $("[data-pause]")?.click(); }
    };
    document.addEventListener("keydown", touches);

    // Le doigt : court = écran suivant ou précédent, long = pause, glissé = autre story ou fermeture.
    cadre.addEventListener("pointerdown", (ev) => {
      if (!ev.isPrimary || ev.target.closest("a,button")) return;
      const enPause = racine.classList.contains("story--pause");
      geste = { x: ev.clientX, y: ev.clientY, enPause, appui: setTimeout(() => { geste.long = true; pause(true); }, 250) };
      cadre.setPointerCapture(ev.pointerId);
    });
    cadre.addEventListener("pointermove", (ev) => {
      if (!geste) return;
      const dx = ev.clientX - geste.x, dy = ev.clientY - geste.y;
      if (!geste.axe && Math.hypot(dx, dy) > 8) { geste.axe = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; pause(true); }
      if (geste.axe) cadre.style.transform = geste.axe === "x" ? `translateX(${dx}px)` : `translateY(${Math.max(0, dy)}px)`;
    });
    const lacher = (ev) => {
      if (!geste) return;
      const { x, y, axe, long, enPause, appui } = geste, dx = ev.clientX - x, dy = ev.clientY - y, r = cadre.getBoundingClientRect();
      clearTimeout(appui);
      geste = null;
      cadre.style.transform = "";
      pause(enPause);
      if (ev.type === "pointercancel") return;
      if (axe === "x" && Math.abs(dx) > 0.2 * r.width) changer(dx < 0 ? 1 : -1);
      else if (axe === "y" && dy > 0.2 * r.height) sortir();
      else if (!axe && !long) avancer(ev.clientX - r.left < 0.25 * r.width ? -1 : 1);
    };
    cadre.addEventListener("pointerup", lacher);
    cadre.addEventListener("pointercancel", lacher);

    ouverte = { racine, touches, avant: document.activeElement, fond: [...document.querySelectorAll("body > :not(script)")] };
    ouverte.fond.forEach((x) => (x.inert = true));
    document.body.append(racine);
    document.documentElement.classList.add("story-ouverte");
    montrer();
    racine.focus({ preventScroll: true });
    return true;
  }

  function fermer() {
    if (!ouverte) return false;
    const { racine, touches, avant, fond } = ouverte;
    ouverte = null;
    document.removeEventListener("keydown", touches);
    racine.remove();
    fond.forEach((x) => (x.inert = false));
    document.documentElement.classList.remove("story-ouverte");
    const cible = avant?.getAttribute?.("href"), rang = document.querySelector(".stories");
    if (rang) rang.outerHTML = rangee();  // le cercle passe en « déjà vue »
    (document.querySelector(`.story-rond[href="${cible}"]`) || avant)?.focus({ preventScroll: true });
    return true;
  }

  return { rangee, ouvrir, fermer };
})();
