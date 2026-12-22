// Génère le flux RSS de la lettre du matin (data/lettre.xml) à partir des dernières éditions.
// Usage : node tools/lettre.js <dossier des éditions (contenant index.json)> <fichier de sortie>
// Le service d'envoi (Brevo, intégration « RSS Campaign ») lit ce flux chaque matin et envoie la lettre aux abonnés.
// Version 2 (décembre 2026) :
//  - liens datés (#edition-AAAA-MM-JJ/a-<id>) : une lettre ouverte plus tard mène toujours au bon article ;
//  - marqueurs de provenance (utm_source=lettre) sur tous les liens vers le site ;
//  - gabarit en tableaux, polices déclarées propriété par propriété, boutons en cellules colorées (Outlook) ;
//  - couleurs de boutons et de textes au contraste AA (4,5:1 au moins) ;
//  - « L'essentiel » lu dans une.essentiel (3 phrases courtes) quand l'édition le fournit ;
//  - par rubrique, un article principal sans réserve de vérification de préférence, et 1 titre de plus ;
//  - dossiers suivis limités à ceux qui ont un fait nouveau, régions, agenda du jour, sport cliquable.
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || 'data/editions', out = process.argv[3] || 'data/lettre.xml';
const SITE = 'https://mosaiq.news/';
const LOGO = process.env.MOSAIQ_LOGO || SITE + 'icon-192.png';
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Couleurs : celles du site, assombries pour les boutons et les petits textes (contraste AA sur blanc)
const C = { ink: '#12151C', soft: '#5A6070', faint: '#646A78', line: '#E1E3E9', bg: '#ECEEF2', card: '#FFFFFF', tint: '#F6F7F9',
  geo: '#0E7C86', fr: '#2D4BD8', om: '#1F6FA8', af: '#A85A14', eco: '#17734B', tech: '#7A4CE0', cul: '#B4467E', sport: '#B8304C', red: '#B23A26' };
const STRIPE = ['#2D4BD8', '#0E7C86', '#D9822B', '#7A4CE0', '#1E8A5A', '#D23F5C']; // couleurs vives du site, décoratives
const RUBS = [['france', 'France', C.fr], ['outremer', 'Outre-mer', C.om], ['afrique', 'Afrique', C.af], ['eco', 'Économie', C.eco], ['tech', 'Tech & Sciences', C.tech], ['culture', 'Culture', C.cul]];
const NAV = [['Géopolitique', 'geopolitique', C.geo], ['France', 'france', C.fr], ['Afrique', 'afrique', C.af], ['Éco', 'eco', C.eco], ['Tech', 'tech', C.tech], ['Culture', 'culture', C.cul], ['Sport', 'sport', C.sport]];
const SPORT_PAGE = [[/foot/i, 'football'], [/basket|nba/i, 'nba'], [/nfl|football am/i, 'nfl'], [/tennis/i, 'tennis'], [/formule|f1/i, 'f1'], [/rugby/i, 'rugby']];
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const TEND = { escalade: ['Escalade', C.red, '▲'], statu_quo: ['Statu quo', C.faint, '■'], detente: ['Détente', C.eco, '▼'] };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// Police déclarée propriété par propriété (Outlook ignore le raccourci « font: »)
const f = (size, weight, lh, fam) => 'font-family:' + (fam || SANS) + ';font-size:' + size + 'px;font-weight:' + (weight || 400) + ';line-height:' + (lh || 1.45) + ';';
const first = s => { s = String(s || ''); const m = s.match(/^(.+?[.!?»])(\s|$)/); return m ? m[1] : s; };
const sentences = s => String(s || '').match(/[^.!?]+(?:[.!?»]+|$)/g)?.map(x => x.trim()).filter(x => x.length > 20) || [];
const slug = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const T = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
const T0 = '<table role="presentation" cellpadding="0" cellspacing="0" border="0"';
const kicker = (t, c) => '<div style="' + f(12, 800, 1) + 'letter-spacing:1.4px;text-transform:uppercase;color:' + c + ';margin:0 0 12px">' + t + '</div>';
const card = (inner, color) => '<tr><td style="padding:0 0 14px">' + T + ' bgcolor="' + C.card + '" style="background:' + C.card + ';border-radius:12px;border-collapse:separate">'
  + (color ? '<tr><td height="5" bgcolor="' + color + '" style="height:5px;line-height:5px;font-size:0;background:' + color + ';border-radius:12px 12px 0 0">&nbsp;</td></tr>' : '')
  + '<tr><td style="padding:24px">' + inner + '</td></tr></table></td></tr>';
const a = (href, txt, color) => '<a href="' + href + '" style="text-decoration:none;color:' + (color || C.ink) + '">' + txt + '</a>';
// boutons « à l'épreuve d'Outlook » : la cellule porte la couleur et la marge intérieure
const btn = (href, txt, color) => T0 + ' style="margin-top:14px"><tr><td bgcolor="' + color + '" style="background:' + color + ';border-radius:999px;padding:11px 20px"><a href="' + href + '" style="' + f(14, 700, 1.1) + 'color:#ffffff;text-decoration:none;display:inline-block">' + txt + '&nbsp;→</a></td></tr></table>';
const btnLine = (href, txt, color) => T0 + ' style="margin-top:12px"><tr><td style="border:2px solid ' + color + ';border-radius:999px;padding:8px 17px"><a href="' + href + '" style="' + f(13, 700, 1.1) + 'color:' + color + ';text-decoration:none;display:inline-block">' + txt + '&nbsp;→</a></td></tr></table>';
const pct = v => (v > 0 ? '+' : '') + String(v).replace('.', ',') + ' %';
const words = s => String(s || '').split(/\s+/).filter(Boolean).length;

// Dossiers suivis (facultatif) : data/suivis.json à côté du dossier des éditions
let suivis = [];
try { const S = JSON.parse(fs.readFileSync(path.join(dir, '..', 'suivis.json'), 'utf8')); suivis = Object.values(S.zones || {}).flat(); } catch (e) { /* bloc omis */ }

const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const items = idx.editions.slice(0, 7).map((ix, k) => {
  let e; try { e = JSON.parse(fs.readFileSync(path.join(dir, ix.date + '.json'), 'utf8')); } catch (err) { return ''; }
  const D = ix.date;
  // lien vers le site : marqueur de provenance + adresse datée pour ce qui dépend de l'édition
  const u = (hash, dated) => SITE + '?utm_source=lettre&utm_medium=email&utm_campaign=' + D + '#' + (dated ? 'edition-' + D + '/' : '') + hash;
  const ed = u('edition-' + D);
  const A = e.articles || [];
  let rows = '';

  // 1. En-tête : bandeau mosaïque, logo, date, navigation par rubrique
  rows += '<tr><td style="padding:0 0 14px">' + T + ' bgcolor="' + C.card + '" style="background:' + C.card + ';border-radius:12px;border-collapse:separate">'
    + '<tr><td style="padding:0">' + T + ' style="table-layout:fixed"><tr>' + STRIPE.map((c, i) => '<td height="6" bgcolor="' + c + '" style="height:6px;line-height:6px;font-size:0;background:' + c + (i === 0 ? ';border-radius:12px 0 0 0' : i === STRIPE.length - 1 ? ';border-radius:0 12px 0 0' : '') + '">&nbsp;</td>').join('') + '</tr></table></td></tr>'
    + '<tr><td style="padding:20px 24px 6px">' + T + '><tr>'
    + '<td style="vertical-align:middle"><a href="' + u('accueil') + '" style="text-decoration:none"><img src="' + LOGO + '" width="40" height="40" alt="Mosaiq" style="vertical-align:middle;border:0;display:inline-block;border-radius:9px;background:#ffffff"><span style="' + f(26, 800, 1) + 'color:' + C.ink + ';letter-spacing:-0.5px;vertical-align:middle;padding-left:8px">mosaiq</span></a></td>'
    + '<td style="vertical-align:middle;text-align:right;' + f(13, 600, 1.4) + 'color:' + C.ink + '">' + esc(ix.date_longue || D) + '<br><span style="font-weight:400;color:' + C.soft + '">Le monde à 7 h. Tous les regards.</span></td>'
    + '</tr></table></td></tr>'
    + '<tr><td style="padding:12px 18px 18px;text-align:center">' + NAV.map(([n, h, c]) => '<a href="' + u(h, true) + '" style="display:inline-block;margin:4px 3px;padding:6px 11px;border-radius:999px;background:' + c + ';color:#ffffff;text-decoration:none;' + f(12, 700, 1) + '">' + n + '</a>').join('') + '</td></tr>'
    + '</table></td></tr>';

  // 2. La une et l'essentiel (une.essentiel si l'édition le fournit, sinon les phrases du chapeau)
  const ess = (e.une && Array.isArray(e.une.essentiel) && e.une.essentiel.length ? e.une.essentiel : sentences(e.une && e.une.chapeau)).slice(0, 4);
  rows += card(kicker('À la une ce matin', C.geo)
    + '<h1 style="margin:0 0 18px;' + f(27, 800, 1.18) + 'color:' + C.ink + ';letter-spacing:-0.3px">' + a(ed, esc((e.une && e.une.titre) || ix.titre)) + '</h1>'
    + T + ' bgcolor="' + C.tint + '" style="background:' + C.tint + ';border-radius:10px;border-collapse:separate"><tr><td style="padding:16px 18px 6px">'
    + '<div style="' + f(12, 800, 1) + 'letter-spacing:1.2px;text-transform:uppercase;color:' + C.soft + ';margin-bottom:12px">L\'essentiel en ' + ess.length + ' points</div>'
    + ess.map((s, i) => T + '><tr><td width="30" style="width:30px;vertical-align:top;padding:0 0 12px">' + T0 + '><tr><td width="22" height="22" bgcolor="' + C.ink + '" style="width:22px;height:22px;border-radius:11px;background:' + C.ink + ';color:#ffffff;text-align:center;' + f(12, 700, 1.8) + '">' + (i + 1) + '</td></tr></table></td><td style="padding:0 0 12px;' + f(16.5, 400, 1.5, SERIF) + 'color:' + C.ink + '">' + esc(s) + '</td></tr></table>').join('')
    + '</td></tr></table>'
    + btn(ed, 'Ouvrir l\'édition du jour', C.ink), C.ink);

  // 3. Le sujet du jour (regards croisés)
  const G = e.geopolitique || [];
  if (G.length) {
    const g = G.slice().sort((x, y) => (y.regards || []).length - (x.regards || []).length)[0];
    const gl = u('g-' + g.id, true);
    let h = kicker('Le sujet du jour · regards croisés', C.geo)
      + '<h2 style="margin:0 0 8px;' + f(22, 800, 1.25) + '">' + a(gl, esc(g.titre)) + '</h2>'
      + '<p style="margin:0 0 16px;' + f(16, 400, 1.55, SERIF) + 'color:' + C.soft + '">' + esc(first(g.chapeau)) + '</p>';
    h += (g.regards || []).slice(0, 4).map(r => {
      const med = [...new Set((r.medias || []).map(m => String(m.nom).replace(/\s*\(.*\)$/, '')))].slice(0, 2).map(esc).join(', ');
      return T + ' style="margin:0 0 10px;border-collapse:separate"><tr>'
        + '<td width="5" bgcolor="' + C.geo + '" style="width:5px;background:' + C.geo + ';border-radius:3px 0 0 3px"></td>'
        + '<td bgcolor="#E8F3F4" style="padding:12px 14px;background:#E8F3F4;border-radius:0 8px 8px 0">'
        + '<div style="' + f(14, 800, 1.35) + 'color:' + C.geo + '">' + esc(r.lecture || r.region) + '</div>'
        + '<div style="' + f(15.5, 400, 1.45, SERIF) + 'color:' + C.ink + ';margin-top:4px">' + esc(r.angle || first(r.texte)) + '</div>'
        + (med ? '<div style="' + f(12, 400, 1.4) + 'color:' + C.soft + ';margin-top:6px">Lu dans : ' + med + '</div>' : '')
        + '</td></tr></table>';
    }).join('');
    h += btn(gl, 'Comparer les ' + (g.regards || []).length + ' regards', C.geo);
    const others = G.filter(x => x !== g);
    if (others.length) h += '<div style="margin-top:22px;padding-top:18px;border-top:1px solid ' + C.line + '">' + kicker('Aussi en géopolitique', C.geo)
      + others.map(x => T + '><tr><td style="padding:0 0 10px;' + f(15.5, 700, 1.4) + '">' + a(u('g-' + x.id, true), esc(x.titre) + ' <span style="color:' + C.geo + '">→</span>') + '</td></tr></table>').join('') + '</div>';
    rows += card(h, C.geo);
  }

  // 4. Les chiffres du matin
  const vals = (e.eco && e.eco.indices && e.eco.indices.valeurs) || [];
  const ind = ['CAC 40', 'S&P 500', 'Nasdaq', 'DAX'].map(n => vals.find(v => v[0] === n)).filter(Boolean);
  const ch = (e.eco && e.eco.chiffres) || [];
  const find = re => ch.find(c => re.test(c.label));
  const extra = [['Brent', find(/brent/i)], ['Or', find(/\bor\b|once d'or/i)], ['Bitcoin', find(/bitcoin/i)], ['OAT 10 ans', find(/OAT/)]].filter(x => x[1]);
  const cells = ind.map(v => [v[0], (v[1] >= 0 ? '▲ ' : '▼ ') + pct(v[1]), v[1] >= 0 ? C.eco : C.red]).concat(extra.map(([l, c]) => [l, c.valeur, C.ink]));
  if (cells.length) {
    const cell = c => c ? '<td width="50%" style="width:50%;padding:10px 12px;border-bottom:1px solid ' + C.line + '">' + T + '><tr><td style="' + f(13, 600, 1.3) + 'color:' + C.soft + '">' + esc(c[0]) + '</td><td style="text-align:right;white-space:nowrap;' + f(15, 800, 1.3) + 'color:' + c[2] + '">' + esc(c[1]) + '</td></tr></table></td>' : '<td width="50%"></td>';
    let t = kicker('Les chiffres du matin', C.eco) + T + ' bgcolor="' + C.tint + '" style="table-layout:fixed;background:' + C.tint + ';border-radius:10px;border-collapse:separate">';
    for (let i = 0; i < cells.length; i += 2) t += '<tr>' + cell(cells.at(i)) + cell(cells.at(i + 1)) + '</tr>';
    t += '</table><div style="' + f(12, 400, 1.4) + 'color:' + C.faint + ';margin-top:8px">' + esc((e.eco.indices && e.eco.indices.titre) || '') + '</div>'
      + btnLine(u('eco', true), 'Marchés et agenda économique', C.eco);
    rows += card(t, C.eco);
  }

  // 5. Les rubriques : article principal (de préférence sans réserve de vérification) + 2 titres au plus
  RUBS.forEach(([id, nom, col]) => {
    const L = A.filter(x => x.rubrique === id);
    if (!L.length) return;
    const top = L.find(x => !x.a_verifier) || L[0];
    const rest = L.filter(x => x !== top).slice(0, 1);
    const tl = u('a-' + top.id, true);
    let h = kicker(nom, col)
      + '<div style="' + f(19, 800, 1.3) + 'margin:0 0 8px">' + a(tl, esc(top.titre)) + '</div>'
      + '<div style="' + f(16, 400, 1.55, SERIF) + 'color:' + C.soft + '">' + esc(top.resume) + '</div>'
      + (top.a_verifier ? '<div style="' + f(12, 400, 1.4) + 'color:' + C.faint + ';margin-top:8px">Certains éléments restent à confirmer : précisions dans l\'article.</div>' : '')
      + btn(tl, 'Lire l\'article', col);
    if (rest.length) h += '<div style="margin-top:20px;padding-top:14px;border-top:1px solid ' + C.line + '">'
      + rest.map(x => T + '><tr><td style="padding:6px 0;' + f(15, 600, 1.45) + '">' + a(u('a-' + x.id, true), esc(x.titre) + ' <span style="color:' + col + ';font-weight:800">→</span>') + '</td></tr></table>').join('') + '</div>';
    if (L.length > 1 + rest.length) h += btnLine(u(id, true), 'Toute la rubrique ' + nom + ' (' + L.length + ' articles)', col);
    rows += card(h, col);
  });

  // 6. En régions : 3 brèves de 3 régions différentes, en tournant chaque jour
  const R = e.regions || [];
  if (R.length) {
    const regs = [...new Set(R.map(b => b.region))];
    const day = Math.floor(Date.parse(D) / 864e5);
    const pickR = [0, 1, 2].map(i => regs.at((day * 3 + i) % regs.length)).filter((x, i, arr) => arr.indexOf(x) === i);
    rows += card(kicker('En régions', C.fr) + pickR.map(r => { const b = R.find(x => x.region === r); return T + ' style="border-bottom:1px solid ' + C.line + '"><tr><td style="padding:10px 0">'
      + '<div style="' + f(11.5, 800, 1.2) + 'letter-spacing:0.6px;text-transform:uppercase;color:' + C.fr + '">' + esc(r) + (b.ville ? ' · ' + esc(b.ville) : '') + '</div>'
      + '<div style="' + f(15, 600, 1.4) + 'margin-top:4px">' + a(u('region-' + slug(r), true), esc(b.titre) + ' <span style="color:' + C.fr + ';font-weight:800">→</span>') + '</div></td></tr></table>'; }).join('')
      + btnLine(u('regions', true), 'Les 13 régions sur la carte', C.fr), C.fr);
  }

  // 7. Sport (chaque brève mène à sa page)
  const sb = (e.sport && e.sport.breves) || [];
  if (sb.length) {
    rows += card(kicker('Sport', C.sport) + sb.map(b => { const pg = (SPORT_PAGE.find(([re]) => re.test((b.discipline || '') + ' ' + (b.id || ''))) || [0, 'sport'])[1];
      return T + '><tr>'
      + '<td width="96" style="width:96px;vertical-align:top;padding:3px 10px 12px 0"><span style="display:inline-block;padding:4px 7px;border-radius:4px;background:#FBE9ED;' + f(10, 800, 1.2) + 'color:' + C.sport + ';text-transform:uppercase;letter-spacing:0.4px">' + esc(b.discipline || '') + '</span></td>'
      + '<td style="padding:0 0 12px;' + f(15, 600, 1.45) + '">' + a(u(pg), esc(b.titre) + ' <span style="color:' + C.sport + ';font-weight:800">→</span>') + '</td></tr></table>'; }).join('')
      + btn(u('sport'), 'Résultats et classements', C.sport), C.sport);
  }

  // 8. À l'agenda aujourd'hui (culture et Outre-mer, date de l'édition)
  const ag = [].concat((e.culture_agenda || []).filter(x => x.date === D).map(x => ['Culture', x.titre + (x.lieu ? ' · ' + x.lieu : ''), C.cul]),
    (e.outremer_agenda || []).filter(x => x.date === D).map(x => [x.territoire || 'Outre-mer', x.texte, C.om])).slice(0, 4);
  if (ag.length) {
    const [y, m, d] = D.split('-').map(Number);
    rows += card(kicker('À l\'agenda · ' + d + ' ' + MOIS.at(m - 1), C.cul) + ag.map(([lab, txt, col]) => T + '><tr><td style="padding:0 0 10px;' + f(15, 400, 1.45) + 'color:' + C.ink + '"><span style="' + f(12, 800, 1.45) + 'color:' + col + ';text-transform:uppercase;letter-spacing:0.4px">' + esc(lab) + '</span>&nbsp; ' + esc(txt) + '</td></tr></table>').join('')
      + btnLine(u('agenda-culture', true), 'L\'agenda des deux semaines', C.cul), C.cul);
  }

  // 9. Dossiers suivis : seulement ceux qui ont un fait nouveau depuis la veille (édition la plus récente)
  if (k === 0 && suivis.length) {
    const prev = new Date(Date.parse(D) - 864e5).toISOString().slice(0, 10);
    const rank = { escalade: 0, detente: 1, statu_quo: 2 };
    const L = suivis.filter(d => d.tendance && TEND[d.tendance.etat]).map(d => ({ d, ev: (d.chronologie || []).find(c => c.date === D || c.date === prev) })).filter(x => x.ev)
      .sort((x, y) => rank[x.d.tendance.etat] - rank[y.d.tendance.etat]).slice(0, 3);
    if (L.length) rows += card(kicker('Les dossiers suivis · ce qui a bougé', C.geo)
      + L.map(({ d, ev }) => { const [lab, col, sym] = TEND[d.tendance.etat]; return T + ' style="border-bottom:1px solid ' + C.line + '"><tr><td style="padding:10px 0">'
        + T + '><tr><td style="' + f(14.5, 800, 1.4) + '">' + a(u('suivi-' + d.id), esc(String(d.titre).split(' : ')[0])) + '</td>'
        + '<td style="text-align:right;white-space:nowrap"><span style="display:inline-block;padding:4px 8px;border-radius:999px;border:1px solid ' + col + ';' + f(11.5, 700, 1) + 'color:' + col + '">' + sym + ' ' + lab + '</span></td></tr></table>'
        + '<div style="' + f(14, 400, 1.45, SERIF) + 'color:' + C.soft + ';margin-top:3px">' + esc(ev.titre) + '</div></td></tr></table>'; }).join('')
      + btnLine(u('geopolitique'), 'Les 11 dossiers suivis', C.geo), C.geo);
  }

  // 10. Partenaire (seulement si l'édition en déclare un : { nom, texte, url, lien })
  if (e.partenaire && e.partenaire.nom && e.partenaire.url) {
    const p = e.partenaire;
    rows += card('<div style="' + f(11, 700, 1) + 'letter-spacing:1px;text-transform:uppercase;color:' + C.faint + ';margin-bottom:10px">Partenaire · ' + esc(p.nom) + '</div>'
      + '<div style="' + f(15, 400, 1.5) + 'color:' + C.ink + '">' + esc(p.texte) + '</div>' + btnLine(esc(p.url), esc(p.lien || 'En savoir plus'), C.ink), C.line);
  }

  // 11. Appel final et pied
  rows += '<tr><td style="padding:0 0 14px">' + T + ' bgcolor="' + C.ink + '" style="background:' + C.ink + ';border-radius:12px;border-collapse:separate"><tr><td style="padding:26px 24px;text-align:center">'
    + '<div style="' + f(20, 800, 1.3) + 'color:#ffffff">Tout le reste est sur mosaiq.news</div>'
    + '<div style="' + f(14, 400, 1.5) + 'color:#C9CDD6;margin:8px 0 16px">' + A.length + ' articles, 13 régions, cartes, dossiers suivis, marchés et résultats sportifs.</div>'
    + T0 + ' align="center"><tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:999px;padding:14px 26px"><a href="' + ed + '" style="' + f(15, 800, 1.1) + 'color:' + C.ink + ';text-decoration:none">Lire l\'édition complète&nbsp;→</a></td></tr></table>'
    + '<div style="' + f(13, 400, 1.5) + 'color:#C9CDD6;margin-top:16px">Mosaiq vous a été utile ? Transférez cette lettre à quelqu\'un qui aime comprendre le monde.</div>'
    + '</td></tr></table></td></tr>';
  rows += '<tr><td style="padding:4px 24px 8px;' + f(12, 400, 1.6) + 'color:' + C.soft + ';text-align:center">'
    + 'Textes rédigés avec l\'aide d\'une intelligence artificielle à partir des sources citées sur le site, sans aucun média du groupe Bolloré.<br>'
    + '<a href="' + u('methode') + '" style="color:' + C.soft + '">Notre méthode</a> · <a href="' + u('accueil') + '" style="color:' + C.soft + '">mosaiq.news</a></td></tr>';

  const pre = esc(ess.at(0) || first(e.une && e.une.chapeau)).slice(0, 140);
  const h = '<div style="display:none;max-height:0;overflow:hidden;opacity:0">' + pre + '</div>'
    + T + ' bgcolor="' + C.bg + '" style="background:' + C.bg + '"><tr><td align="center" style="padding:14px 10px">'
    + T + ' style="max-width:600px">' + rows + '</table>'
    + '</td></tr></table>';
  const d = new Date(D + 'T06:00:00+01:00');
  // titre de l'élément = objet du message : le titre de la une, sans préfixe ni date
  return '<item><title>' + esc((e.une && e.une.titre) || ix.titre) + '</title><link>' + esc(ed) + '</link><guid isPermaLink="false">mosaiq-' + D + '</guid><pubDate>' + d.toUTCString() + '</pubDate><description><![CDATA[' + h.replace(/]]>/g, ']]&gt;') + ']]></description></item>';
}).filter(Boolean).join('\n');
const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Mosaiq — la lettre du matin</title><link>' + SITE + '</link><description>Le monde à 7 h. Tous les regards. L\'essentiel de l\'édition du jour.</description><language>fr</language><lastBuildDate>' + new Date().toUTCString() + '</lastBuildDate>\n' + items + '\n</channel></rss>\n';
fs.writeFileSync(out, xml);
console.log('lettre.xml :', (xml.match(/<item>/g) || []).length, 'éditions');
