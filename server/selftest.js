// Test de robustesse : fait jouer des bots entre eux sur de nombreuses parties.
import { Game } from './game.js';
import { botStep } from './bots.js';
import { BOARD } from '../shared/board.js';

let games = 0, stats = { goulagFights: 0, hijacks: 0, swaps: 0, traffic: 0, casino: 0, wins: 0, stalls: 0, botOffers: 0, botCounters: 0, botDeals: 0 };
for (let g = 0; g < 200; g++) {
  const game = new Game('T' + g);
  game.goulagCinematicMs = 0; // pas d'affichage : le duel démarre tout de suite
  for (let i = 0; i < 5; i++) game.addPlayer({ name: 'B' + i, token: null, isBot: true });
  game.hostId = game.players[0].id;
  game.start(game.hostId);
  let fakeNow = 0;
  game.botClock = () => fakeNow; // chaque action de bot « dure » une seconde
  let steps = 0, idle = 0;
  while (game.phase === 'playing' && steps < 20000) {
    steps++;
    fakeNow += 1000;
    if (game.fight) {
      stats.goulagFights++;
      const f = game.fight;
      f.stop();
      game.endFight(f.ids[Math.random() < 0.5 ? 0 : 1]);
      continue;
    }
    if (game.auction) { game.endAuction(); continue; }
    const acted = botStep(game);
    if (!acted) { idle++; if (idle > 5) { stats.stalls++; console.log('STALL', JSON.stringify(game.turn), game.players.map(p => [p.name, p.money, p.status])); break; } }
    else idle = 0;
    // invariants
    for (const [i, pr] of Object.entries(game.props)) {
      if (pr.houses < 0 || pr.houses > 5) throw new Error('houses');
      if (pr.owner && !game.player(pr.owner)) throw new Error('owner');
      if (pr.owner && game.player(pr.owner).status !== 'alive') throw new Error('dead owner ' + BOARD[i].name);
    }
  }
  for (const e of game.events) { if (e.type === 'hijack') stats.hijacks++; }
  stats.hijacks += game.log.filter(l => l.text.includes('détourne')).length;
  stats.swaps += game.log.filter(l => l.text.includes('Échange forcé :')).length;
  stats.traffic += game.log.filter(l => l.text.includes('marchandise')).length;
  stats.casino += game.log.filter(l => l.text.startsWith("🎰")).length;
  if (game.phase === 'ended') stats.wins++;
  stats.botOffers += game.log.filter(l => l.text.includes('propose un échange')).length;
  stats.botCounters += game.log.filter(l => l.text.includes('contre-proposition')).length;
  stats.botDeals += game.log.filter(l => l.text.includes('accepte l’échange')).length;
  games++;
  game.destroy();
}
console.log('parties', games, stats);
if (!stats.botOffers || !stats.botCounters || !stats.botDeals) throw new Error('les bots ne négocient pas entre eux');

// Négociation : un bot fait une contre-proposition à une offre trop basse d'un humain, puis accepte
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('N');
  const hum = game.addPlayer({ name: 'H', token: null });
  const bot = game.addPlayer({ name: 'B', token: null, isBot: true });
  game.hostId = hum.id;
  game.start(hum.id);
  let now = 0;
  game.botClock = () => now;
  const tick = () => { botStep(game); now += 5000; botStep(game); };
  game.props[39].owner = bot.id; // New York
  game.handle(hum.id, { type: 'proposeTrade', to: bot.id, offer: { money: 350, props: [], cards: 0 }, request: { money: 0, props: [39], cards: 0 } });
  tick();
  const c = game.trades.find((t) => t.from === bot.id && t.to === hum.id);
  assert(c && c.counter && c.round === 1 && c.request.money > 350, 'contre-proposition du bot : ' + JSON.stringify(game.trades));
  game.handle(hum.id, { type: 'acceptTrade', id: c.id });
  assert(game.props[39].owner === hum.id, 'échange conclu après négociation');
  // une offre ridicule est refusée sans discussion
  game.props[37].owner = bot.id;
  game.handle(hum.id, { type: 'proposeTrade', to: bot.id, offer: { money: 10, props: [], cards: 0 }, request: { money: 0, props: [37], cards: 0 } });
  tick();
  assert(!game.trades.length, 'offre ridicule refusée');
  console.log('négociation OK : contre-proposition à', c.request.money, '$');
}

// Statistiques : une partie terminée doit avoir un historique cohérent
{
  const game = new Game('S');
  game.goulagCinematicMs = 0;
  for (let i = 0; i < 4; i++) game.addPlayer({ name: 'B' + i, token: null, isBot: true });
  game.hostId = game.players[0].id;
  game.start(game.hostId);
  for (let k = 0; k < 20000 && game.phase === 'playing'; k++) {
    if (game.fight) { const f = game.fight; f.stop(); game.endFight(f.ids[0]); continue; }
    if (game.auction) { game.endAuction(); continue; }
    botStep(game);
  }
  const st = game.publicState().stats;
  if (game.phase === 'ended') {
    if (!st || st.history.length < 2) throw new Error('historique manquant');
    const sum = Object.values(st.players).reduce((a, p) => a + p.rolls, 0);
    console.log('stats OK : tours', st.turns, '· points de courbe', st.history.length, '· lancers', sum);
  }
}

// Règles ajoutées : casino, revente à la banque, contre-proposition d'échange
{
  const { CASINO, casinoPayout, resaleValue } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  assert(casinoPayout([5, 5, 5], 10) === 200 && casinoPayout([0, 0, 3], 10) === 15 && casinoPayout([0, 1, 2], 10) === 0, 'gains casino');
  const game = new Game('R');
  const a = game.addPlayer({ name: 'A', token: 'a' });
  const b = game.addPlayer({ name: 'B', token: 'b' });
  game.start(a.id);
  const cur = game.current;
  const casino = BOARD.findIndex((c) => c.type === 'casino');
  cur.pos = casino - 3;
  game.forcedDice = [[1, 2]];
  game.handle(cur.id, { type: 'roll' });
  assert(game.turn.pending?.type === 'casino', 'arrivée au casino');
  for (let k = 0; k < CASINO.MAX_SPINS; k++) game.handle(cur.id, { type: 'casinoSpin', bet: 10 });
  let refused = false;
  try { game.handle(cur.id, { type: 'casinoSpin', bet: 10 }); } catch { refused = true; }
  assert(refused, 'limite de parties');
  game.handle(cur.id, { type: 'casinoLeave' });
  assert(!game.turn.pending && game.turn.phase === 'done', 'sortie du casino');
  const other = game.players.find((p) => p.id !== cur.id);
  game.props[1].owner = cur.id;
  const before = cur.money;
  game.handle(cur.id, { type: 'sellProperty', cell: 1 });
  assert(!game.props[1].owner && cur.money === before + resaleValue(BOARD[1]), 'revente');
  game.props[3].owner = other.id;
  game.handle(cur.id, { type: 'proposeTrade', to: other.id, offer: { money: 10 }, request: { props: [3] } });
  const t = game.trades[0];
  game.handle(other.id, { type: 'counterTrade', id: t.id, offer: { props: [3] }, request: { money: 100 } });
  assert(game.trades.length === 1 && game.trades[0].counter && game.trades[0].to === cur.id, 'contre-proposition');
  game.handle(cur.id, { type: 'acceptTrade', id: game.trades[0].id });
  assert(game.props[3].owner === cur.id, 'échange conclu');
  game.destroy();
  console.log('casino / revente / négociation OK');
}

// Détournement : prix fixe, cible tirée au hasard au paiement parmi les villes adverses construites
{
  const { RULES } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const seen = new Set();
  for (let k = 0; k < 60; k++) {
    const game = new Game('H');
    const a = game.addPlayer({ name: 'A', token: 'a' });
    game.addPlayer({ name: 'B', token: 'b' });
    game.start(a.id);
    const cur = game.current;
    const other = game.players.find((p) => p.id !== cur.id);
    Object.assign(game.props[1], { owner: other.id, houses: 2 });
    Object.assign(game.props[39], { owner: other.id, houses: 5 });
    Object.assign(game.props[37], { owner: cur.id, houses: 3 }); // la sienne n'est jamais visée
    cur.pos = 3;
    game.forcedDice = [[1, 1]];
    game.handle(cur.id, { type: 'roll' });
    if (game.turn.pending?.type === 'buy') game.handle(cur.id, { type: 'decline' });
    const pend = game.turn.pending;
    assert(pend?.type === 'hijack' && pend.target === undefined && pend.cost === RULES.HIJACK_PRICE, 'offre sans cible');
    const money = cur.money;
    game.handle(cur.id, { type: 'hijack', accept: true });
    const ev = game.events.find((e) => e.type === 'hijack');
    assert([1, 39].includes(ev.cell) && game.props[ev.cell].houses === 0 && cur.money === money - RULES.HIJACK_PRICE, 'destruction');
    assert(game.props[37].houses === 3, 'sa ville épargnée');
    seen.add(ev.cell);
    game.destroy();
  }
  assert(seen.size === 2, 'tirage aléatoire');
  console.log('détournement aléatoire OK');
}

// Cartes : l'effet attend que le joueur ait cliqué
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('C');
  const a = game.addPlayer({ name: 'A', token: 'a' });
  game.addPlayer({ name: 'B', token: 'b' });
  game.start(a.id);
  const cur = game.current;
  game.decks.chance = ['c_ny', ...game.decks.chance.filter((x) => x !== 'c_ny')];
  game.forcedDice = [[3, 4]];
  game.handle(cur.id, { type: 'roll' });
  assert(cur.pos === 7 && game.turn.pending?.type === 'card' && game.turn.pending.cardId === 'c_ny', 'carte en attente');
  let blocked = false;
  try { game.handle(cur.id, { type: 'endTurn' }); } catch { blocked = true; }
  assert(blocked, 'tour bloqué tant que la carte n’est pas validée');
  game.handle(cur.id, { type: 'cardOk' });
  assert(cur.pos === 39 && game.turn.pending?.type === 'buy', 'déplacement après le clic');
  game.destroy();
  console.log('cartes validées par le joueur OK');
}

// Déconnexion : la partie attend pendant le décompte, puis un bot prend la place ; retour par jeton ou pseudo
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('D');
  const a = game.addPlayer({ name: 'Alice', token: 'ta' });
  const b = game.addPlayer({ name: 'Bob', token: 'tb' });
  game.start(a.id);
  const away = game.current;
  game.markDisconnected(away);
  away.disconnectedAt -= 60000; // déconnecté depuis longtemps, mais décompte pas fini
  assert(!botStep(game), 'personne ne joue pendant le décompte');
  away.abandonAt = Date.now() - 1;
  game.checkDisconnections(3000, true);
  assert(away.botControlled && away.status === 'alive', 'bot à la fin du décompte');
  assert(botStep(game), 'le bot joue à sa place');
  // retour depuis un autre appareil : nouveau jeton, même pseudo
  const back = game.findReturning('nouveau', away.name.toUpperCase());
  assert(back === away && away.token === 'nouveau', 'reprise par pseudo');
  game.markReconnected(back);
  assert(!away.botControlled && away.connected, 'reprend la main');
  assert(game.findReturning('inconnu', 'Bob') === null, 'pas de vol de place d’un joueur connecté');
  game.destroy();
  void b;
  console.log('déconnexion / bot / retour OK');
}

// Faillite : le créancier ne récupère que l'argent, les propriétés reviennent à la banque
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('B');
  game.goulagCinematicMs = 0;
  const a = game.addPlayer({ name: 'A', token: 'a' });
  game.addPlayer({ name: 'B', token: 'b' });
  game.addPlayer({ name: 'C', token: 'c' });
  game.start(a.id);
  const [p, creditor] = game.players;
  Object.assign(game.props[1], { owner: p.id, houses: 2 });
  Object.assign(game.props[3], { owner: p.id, houses: 2 });
  game.props[5].owner = p.id;
  p.jailCards = ['c_jailfree'];
  p.money = -40;
  p.debtCreditor = creditor.id;
  const before = creditor.money;
  game.bankrupt(p);
  assert(!game.props[1].owner && !game.props[3].owner && !game.props[5].owner, 'propriétés à la banque');
  assert(creditor.money === before + 60, 'le créancier récupère l’argent (bâtiments revendus 100 $ - dette 40 $)');
  assert(creditor.jailCards.length === 0 && game.decks.chance.includes('c_jailfree'), 'cartes rendues au paquet');
  game.destroy();
  console.log('faillite : argent seul au créancier OK');
}

// Simple visite : le visiteur vole 75 $ à chaque prisonnier (ce qui lui reste s'il a moins)
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('V');
  const a = game.addPlayer({ name: 'A', token: 'a' });
  game.addPlayer({ name: 'B', token: 'b' });
  game.addPlayer({ name: 'C', token: 'c' });
  game.addPlayer({ name: 'D', token: 'd' });
  game.start(a.id);
  const [v, rich, poor, free] = game.players;
  for (const q of [rich, poor]) { q.pos = 10; q.jail = { in: true, turns: 0, heavy: false }; }
  rich.money = 500;
  poor.money = 30;
  free.pos = 10;
  free.money = 500;
  const before = v.money;
  v.pos = 10;
  game.land(v);
  assert(rich.money === 350 && poor.money === 0, 'prisonniers détroussés');
  assert(free.money === 500, 'un simple visiteur n’est pas volé');
  assert(v.money === before + 180, 'le visiteur empoche 150 + 30');
  assert(game.events.filter((e) => e.type === 'jailVisit').length === 2, 'une cinématique par prisonnier');
  game.settings.jailVisitSteal = false;
  game.land(v);
  assert(rich.money === 350, 'règle désactivable');
  game.destroy();
  console.log('simple visite : vol des prisonniers OK');
}

// Pause : la moitié des joueurs humains connectés doit voter, pour mettre en pause comme pour reprendre
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('P');
  const a = game.addPlayer({ name: 'A', token: 'a' });
  const b = game.addPlayer({ name: 'B', token: 'b' });
  const c = game.addPlayer({ name: 'C', token: 'c' });
  game.addPlayer({ name: 'D', token: 'd' });
  game.start(a.id);
  const cur = game.player(game.turn.pid);
  game.handle(a.id, { type: 'votePause' });
  assert(!game.paused, 'un vote sur quatre ne suffit pas');
  game.handle(b.id, { type: 'votePause' });
  assert(game.paused && game.publicState().pause.on, 'deux votes sur quatre : pause');
  let refused = false;
  try { game.handle(cur.id, { type: 'roll' }); } catch { refused = true; }
  assert(refused, 'aucune action pendant la pause');
  game.handle(c.id, { type: 'votePause' });
  assert(game.paused, 'un vote ne suffit pas pour reprendre');
  game.handle(c.id, { type: 'votePause', on: false });
  assert(game.pause.votes.size === 0, 'vote retiré');
  game.handle(a.id, { type: 'votePause' });
  game.markDisconnected(b);
  game.markDisconnected(c);
  game.markDisconnected(game.players.find((p) => p.name === 'D'));
  assert(!game.paused, 'les déconnectés ne comptent plus : le vote restant suffit pour reprendre');
  game.destroy();
  console.log('pause par vote OK');
}

// Échanges avec un joueur dans le négatif, détournement depuis son aéroport, loyers en prison, Régime de Vichy
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('R');
  const a = game.addPlayer({ name: 'A', token: 'a' });
  const b = game.addPlayer({ name: 'B', token: 'b' });
  const c = game.addPlayer({ name: 'C', token: 'c' });
  game.start(a.id);
  assert(game.settings.auction === false, 'enchères décochées par défaut');
  // échanges : B est à -50 $
  b.money = -50;
  game.props[1].owner = b.id;
  game.props[3].owner = a.id;
  const t1 = game.actProposeTrade(a, { to: b.id, offer: { money: 100 }, request: { props: [1] } });
  assert(t1, 'on peut proposer de l’argent à un joueur dans le négatif');
  const t2 = game.actProposeTrade(b, { to: a.id, offer: { props: [1] }, request: { money: 80 } });
  assert(t2, 'un joueur dans le négatif peut proposer un échange');
  let refused = false;
  try { game.actProposeTrade(b, { to: a.id, offer: { money: 10 }, request: { props: [3] } }); } catch { refused = true; }
  assert(refused, 'il ne peut pas offrir de l’argent qu’il n’a pas');
  game.actAcceptTrade(b, t1.id);
  assert(b.money === 50 && game.props[1].owner === a.id, 'échange conclu, dette remboursée');
  // détournement : 50 $ depuis son propre aéroport
  game.props[5].owner = a.id;
  Object.assign(game.props[1], { owner: b.id, houses: 2 });
  game.offerHijack(a, 5);
  assert(game.turn.pending?.cost === 50, 'détournement à 50 $ depuis son aéroport');
  game.props[5].owner = c.id;
  game.offerHijack(a, 5);
  assert(game.turn.pending?.cost === 150, 'détournement à 150 $ sinon');
  game.turn.pending = null;
  // loyers en prison
  game.props[1].houses = 0;
  c.jail = { in: true, turns: 0, heavy: false };
  Object.assign(game.props[6], { owner: c.id, houses: 0 });
  game.settings.rentInJail = false;
  const before = a.money;
  a.pos = 6;
  game.land(a);
  assert(a.money === before, 'propriétaire en prison : pas de loyer si la règle est désactivée');
  game.settings.rentInJail = true;
  game.land(a);
  assert(a.money < before, 'loyer payé sinon');
  c.jail = { in: false, turns: 0, heavy: false };
  // Régime de Vichy
  game.formAlliance(a);
  const partner = game.player(game.partnerOf(a.id));
  assert(partner && partner.id !== a.id, 'alliance formée');
  const other = [b, c].find((p) => p.id !== partner.id);
  Object.assign(game.props[39], { owner: partner.id, houses: 0 });
  const am = a.money;
  a.pos = 39;
  game.land(a);
  assert(a.money === am, 'pas de loyer chez son collaborateur');
  const pm = partner.money;
  const aa = a.money;
  const om = other.money;
  other.pos = 39;
  game.land(other);
  const rent = om - other.money;
  assert(rent > 0 && partner.money - pm + (a.money - aa) === rent && a.money - aa === Math.floor(rent / 2), 'loyer partagé');
  game.turnCount += 100;
  game.expireAlliances();
  assert(!game.partnerOf(a.id), 'fin de l’alliance');
  game.destroy();
  console.log('négatif / détournement / prison / Vichy OK');
}

// Grand plateau : parties de bots complètes, cartes « aller à » résolues par nom
{
  const { BOARDS } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const B = BOARDS.big;
  assert(B.n === 56 && B.side === 14 && B.jail === 14 && B.gotojail === 42, 'géométrie du grand plateau');
  assert(Object.keys(B.countryCells).length === 12 && B.cells[28].type === 'parking', 'pays et coins du grand plateau');
  let ended = 0, maxPos = 0, stalls = 0;
  for (let g = 0; g < 60; g++) {
    const game = new Game('BIG' + g);
    game.goulagCinematicMs = 0;
    game.settings.bigBoard = true;
    for (let i = 0; i < 4; i++) game.addPlayer({ name: 'B' + i, token: null, isBot: true });
    game.hostId = game.players[0].id;
    game.start(game.hostId);
    assert(Object.keys(game.props).length === B.ownable.length, 'propriétés du grand plateau');
    let now = 0, idle = 0;
    game.botClock = () => now;
    for (let k = 0; k < 30000 && game.phase === 'playing'; k++) {
      now += 1000;
      if (game.fight) { const f = game.fight; f.stop(); game.endFight(f.ids[0]); continue; }
      if (game.auction) { game.endAuction(); continue; }
      if (!botStep(game)) { if (++idle > 5) { stalls++; break; } } else idle = 0;
      for (const p of game.players) { maxPos = Math.max(maxPos, p.pos); if (p.jail.in) assert(p.pos === B.jail, 'prison du grand plateau'); }
    }
    if (game.phase === 'ended') ended++;
    game.destroy();
  }
  assert(!stalls && maxPos > 40, `grand plateau : ${stalls} blocages, case max ${maxPos}`);
  // carte « Rendez-vous à Rome » : la bonne case sur chaque plateau
  for (const big of [false, true]) {
    const game = new Game('ROME');
    game.settings.bigBoard = big;
    const a = game.addPlayer({ name: 'A', token: null });
    game.addPlayer({ name: 'C', token: null });
    game.hostId = a.id;
    game.start(a.id);
    const p = game.current;
    game.applyCard(p, { action: { kind: 'moveTo', cell: 'Rome' } });
    assert(game.B.cells[p.pos].name === 'Rome', 'carte Rome');
  }
  console.log('grand plateau OK :', ended, 'parties terminées sur 60');
}

// Dé spécial et roulette
{
  const { ROULETTE, roulettePayout } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  assert(roulettePayout('red', 1, 10) === 20 && roulettePayout('red', 0, 10) === 0 && roulettePayout(17, 17, 10) === 360 && roulettePayout('d3', 30, 10) === 30, 'gains roulette');
  assert(ROULETTE.ORDER.length === 37 && new Set(ROULETTE.ORDER).size === 37, 'roue complète');
  const game = new Game('DIE');
  const a = game.addPlayer({ name: 'A', token: null });
  game.addPlayer({ name: 'C', token: null });
  game.hostId = a.id;
  game.start(a.id);
  const p = game.current;
  game.decks.chance = ['c_die', ...game.decks.chance.filter((x) => x !== 'c_die')];
  game.drawCard(p, 'chance');
  const v = game.turn.pending.value;
  assert(v >= 1 && v <= 12 && game.turn.pending.text.includes(String(v)) && !game.turn.pending.text.includes('{n}'), 'valeur du dé sur la carte');
  game.handle(p.id, { type: 'cardOk' });
  assert(p.specialDice.length === 1 && p.specialDice[0] === v, 'dé gardé');
  game.turn.phase = 'roll'; game.turn.rolled = false; game.turn.pending = null;
  p.pos = 0;
  game.handle(p.id, { type: 'useSpecialDie', value: v });
  assert(p.specialDice.length === 0 && game.turn.special && !game.turn.extraRoll, 'dé utilisé, pas de double');
  assert(p.pos === v || p.jail.in, 'avance de la valeur du dé');
  // roulette
  game.turn.pending = { type: 'casino', cell: 8, spins: 0, last: null };
  p.money = 1000;
  game.handle(p.id, { type: 'rouletteSpin', bet: 100, on: 'red' });
  const r = game.turn.pending.roulette;
  assert(r && r.n >= 0 && r.n <= 36 && p.money === 900 + r.win && game.turn.pending.spins === 1, 'tour de roulette');
  let bad = false;
  try { game.handle(p.id, { type: 'rouletteSpin', bet: 10, on: 'violet' }); } catch { bad = true; }
  assert(bad, 'pari invalide refusé');
  console.log('dé spécial / roulette OK : dé', v, '· roulette', r.n);
}

// 16 joueurs, sur les deux plateaux
{
  const { RULES, PLAYER_COLORS } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  assert(RULES.MAX_PLAYERS === 16 && new Set(PLAYER_COLORS).size >= 16, '16 couleurs');
  for (const big of [false, true]) {
    for (let g = 0; g < 10; g++) {
      const game = new Game('X' + g);
      game.goulagCinematicMs = 0;
      game.settings.bigBoard = big;
      const host = game.addPlayer({ name: 'H', token: null });
      game.hostId = host.id;
      for (let i = 0; i < 15; i++) game.addBot(host.id);
      let full = false;
      try { game.addBot(host.id); } catch { full = true; }
      assert(full && game.players.length === 16, '16 joueurs max');
      assert(new Set(game.players.map((p) => p.color)).size === 16 && new Set(game.players.map((p) => p.name)).size === 16, 'couleurs et noms distincts');
      host.isBot = true; // l'hôte laisse jouer l'IA
      game.start(host.id);
      let now = 0, idle = 0;
      game.botClock = () => now;
      for (let k = 0; k < 60000 && game.phase === 'playing'; k++) {
        now += 1000;
        if (game.fight) { const f = game.fight; f.stop(); game.endFight(f.ids[0]); continue; }
        if (game.auction) { game.endAuction(); continue; }
        if (!botStep(game)) { if (++idle > 5) throw new Error('blocage à 16 joueurs'); } else idle = 0;
      }
      game.destroy();
    }
  }
  console.log('16 joueurs OK');
}

// Crise des subprimes, bourse et kamikaze
{
  const { RULES, housePrice } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const setup = (n = 3) => {
    const game = new Game('ECO');
    const ps = Array.from({ length: n }, (_, i) => game.addPlayer({ name: 'J' + i, token: 't' + i }));
    game.hostId = ps[0].id;
    game.start(ps[0].id);
    return { game, ps: game.players };
  };
  // fait passer des tours de table sans jouer (seulement le compteur de tours et ses effets)
  const rounds = (game, r) => { for (let k = 0; k < r * game.alive.length; k++) game.beginTurn(game.alive[k % game.alive.length]); };

  // crise : loyers ÷ 2 et revente des bâtiments ÷ 2, pendant CRISIS_ROUNDS tours de table
  {
    const { game, ps } = setup();
    const [a, b] = ps;
    for (const i of game.B.countryCells.usa) Object.assign(game.props[i], { owner: b.id, houses: 2 });
    const ny = game.B.find('New York');
    const rent = game.rentFor(ny);
    game.applyCard(a, { action: { kind: 'subprime' } });
    assert(game.crisis && game.rentFor(ny) === Math.floor(rent / 2), 'loyer divisé par 2 pendant la crise');
    assert(game.events.some((e) => e.type === 'subprime'), 'cinématique de la crise');
    const before = b.money;
    game.turn.pid = b.id;
    game.handle(b.id, { type: 'sell', cell: ny });
    assert(b.money - before === housePrice(game.B.cells[ny]) / 4, 'revente de bâtiment divisée par 2');
    rounds(game, RULES.CRISIS_ROUNDS);
    assert(!game.crisis && game.rentFor(ny) === game.baseRent(ny), 'fin de la crise');
  }

  // bourse : vote de la moitié des joueurs, placement bloqué puis gain garanti
  {
    const { game, ps } = setup(4);
    const [a, b] = ps;
    let refused = false;
    try { game.handle(a.id, { type: 'invest', amount: 100 }); } catch { refused = true; }
    assert(refused, 'placement impossible avant le vote');
    game.handle(a.id, { type: 'voteStock' });
    assert(!game.stock.on, '1 vote sur 4 ne suffit pas');
    game.handle(b.id, { type: 'voteStock' });
    assert(game.stock.on && game.publicState().stock.on, 'la moitié des votes ouvre la bourse');
    a.money = 1000;
    game.handle(a.id, { type: 'invest', amount: 400 });
    assert(a.money === 600 && a.investments.length === 1, 'argent placé');
    game.handle(a.id, { type: 'invest', amount: 10 });
    game.handle(a.id, { type: 'invest', amount: 10 });
    let capped = false;
    try { game.handle(a.id, { type: 'invest', amount: 10 }); } catch { capped = true; }
    assert(capped && a.investments.length === 3, 'au plus 3 placements en cours');
    a.investments.splice(1); a.money = 600;
    let locked = false;
    try { game.handle(a.id, { type: 'sellInvestment', id: a.investments[0].id }); } catch { locked = true; }
    assert(locked, 'placement bloqué');
    assert(Math.round(game.netWorth(a)) >= 1000, 'le placement compte dans la fortune');
    const rate = a.investments[0].rate;
    rounds(game, RULES.STOCK_LOCK_ROUNDS);
    assert(!a.investments.length && a.money === 600 + 400 + Math.round(400 * rate) && rate >= RULES.STOCK_RATE_MIN, 'gain à l’échéance');

    // krach : la valeur est divisée par 2, puis remonte après la crise jusqu'à la mise
    game.handle(a.id, { type: 'invest', amount: 200 });
    game.applyCard(b, { action: { kind: 'subprime' } });
    const inv = a.investments[0];
    assert(inv.crashed && game.investmentValue(inv) === 100, 'krach de la bourse');
    rounds(game, RULES.CRISIS_ROUNDS);
    assert(!game.crisis && a.investments.length === 1, 'toujours en attente après la crise');
    const m = a.money;
    rounds(game, 6);
    assert(!a.investments.length && a.money === m + 200, 'remontée jusqu’à la mise');

    // revente à perte d'un placement effondré
    game.handle(a.id, { type: 'invest', amount: 300 });
    game.applyCard(b, { action: { kind: 'subprime' } });
    const m2 = a.money;
    game.handle(a.id, { type: 'sellInvestment', id: a.investments[0].id });
    assert(a.money === m2 + 150 && !a.investments.length, 'revente à perte');
  }

  // kamikaze : bâtiments de sa case et des deux voisines détruits, puis faillite
  {
    const { game, ps } = setup();
    const [a, b] = ps;
    game.decks.chance = ['c_kamikaze', ...game.decks.chance.filter((x) => x !== 'c_kamikaze')];
    game.turn.pid = a.id;
    a.pos = 0;
    game.drawCard(a, 'chance');
    game.handle(a.id, { type: 'cardOk' });
    assert(a.kamikazeCards.length === 1 && !game.decks.chance.includes('c_kamikaze'), 'carte gardée');
    const n = game.B.n;
    const ny = game.B.find('New York'); // juste avant Départ
    const rio = game.B.find('Rio de Janeiro'); // juste après
    const far = game.B.find('Paris');
    for (const i of [ny, rio, far]) Object.assign(game.props[i], { owner: b.id, houses: 3 });
    game.handle(a.id, { type: 'bankrupt', kamikaze: true });
    assert(game.props[ny].houses === 0 && game.props[rio].houses === 0 && game.props[far].houses === 3, 'trois cases rasées, pas plus');
    assert(a.status !== 'alive' && game.decks.chance.includes('c_kamikaze'), 'faillite et carte remise dans le paquet');
    const ev = game.events.find((e) => e.type === 'kamikaze');
    assert(ev && ev.cells.length === 3 && ev.cells.includes(n - 1) && ev.destroyed.length === 2, 'évènement kamikaze');
  }
  console.log('crise / bourse / kamikaze OK');
}

// Parties de bots avec la bourse ouverte : placements, krachs et kamikazes sans blocage
{
  let invested = 0, crises = 0, kamikazes = 0;
  for (let g = 0; g < 40; g++) {
    const game = new Game('BRS' + g);
    game.goulagCinematicMs = 0;
    for (let i = 0; i < 4; i++) game.addPlayer({ name: 'B' + i, token: null, isBot: true });
    game.hostId = game.players[0].id;
    game.start(game.hostId);
    game.stock = { on: true, votes: new Set() };
    let now = 0, idle = 0;
    game.botClock = () => now;
    for (let k = 0; k < 30000 && game.phase === 'playing'; k++) {
      now += 1000;
      if (game.fight) { const f = game.fight; f.stop(); game.endFight(f.ids[0]); continue; }
      if (game.auction) { game.endAuction(); continue; }
      if (!botStep(game)) { if (++idle > 5) throw new Error('blocage avec la bourse'); } else idle = 0;
      for (const p of game.players) if (!Number.isFinite(p.money)) throw new Error('argent invalide');
    }
    invested += game.log.filter((l) => l.text.includes('en bourse')).length;
    crises += game.log.filter((l) => l.text.startsWith('📉 Crise')).length;
    kamikazes += game.log.filter((l) => l.text.includes('se fait sauter')).length;
    game.destroy();
  }
  if (!invested) throw new Error('les bots ne placent jamais en bourse');
  console.log('bots en bourse OK :', invested, 'placements,', crises, 'crises,', kamikazes, 'kamikazes');
}

// Caisse de communauté « chauves » : 200 $ volés, jamais plus que ce qui reste
{
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const game = new Game('BALD');
  const a = game.addPlayer({ name: 'A', token: 'a' });
  game.addPlayer({ name: 'B', token: 'b' });
  game.hostId = a.id;
  game.start(a.id);
  const p = game.current;
  p.money = 500;
  game.decks.chest = ['h_bald', ...game.decks.chest.filter((x) => x !== 'h_bald')];
  game.drawCard(p, 'chest');
  game.handle(p.id, { type: 'cardOk' });
  assert(p.money === 300, 'vol de 200 $');
  assert(game.events.some((e) => e.type === 'baldChase' && e.amount === 200), 'cinématique des chauves');
  p.money = 70;
  game.applyCard(p, { action: { kind: 'baldChase' } });
  assert(p.money === 0, 'ils prennent ce qui reste');
  p.money = -50;
  game.applyCard(p, { action: { kind: 'baldChase' } });
  assert(p.money === -50, 'rien à voler quand on est dans le négatif');
  console.log('chauves OK');
}

// Héritage : tout céder sans contrepartie est taxé chez celui qui reçoit ; un vrai échange ne l'est pas
{
  const { RULES } = await import('../shared/board.js');
  const assert = (c, m) => { if (!c) throw new Error(m); };
  const setup = () => {
    const game = new Game('HER');
    const a = game.addPlayer({ name: 'A', token: 'a' });
    const b = game.addPlayer({ name: 'B', token: 'b' });
    game.hostId = a.id;
    game.start(a.id);
    game.settings.freeParkingPot = true;
    return { game, a: game.player(a.id), b: game.player(b.id) };
  };
  {
    const { game, a, b } = setup();
    const ny = game.B.find('New York');
    game.props[ny].owner = a.id;
    a.money = 600;
    b.money = 1000;
    const pot = game.pot;
    game.handle(a.id, { type: 'proposeTrade', to: b.id, offer: { money: 600, props: [ny], cards: 0 }, request: { money: 0, props: [], cards: 0 } });
    game.handle(b.id, { type: 'acceptTrade', id: game.trades[0].id });
    const tax = Math.round((600 + 400) * RULES.INHERITANCE_TAX);
    assert(b.money === 1000 + 600 - tax && game.props[ny].owner === b.id, `droits de succession (${b.money})`);
    assert(game.pot === pot + tax && game.events.some((e) => e.type === 'inheritance'), 'taxe dans la cagnotte et annonce');
  }
  {
    // un cadeau partiel ou un vrai échange n'est pas un héritage
    const { game, a, b } = setup();
    a.money = 1000;
    b.money = 1000;
    game.handle(a.id, { type: 'proposeTrade', to: b.id, offer: { money: 300, props: [], cards: 0 }, request: { money: 0, props: [], cards: 0 } });
    game.handle(b.id, { type: 'acceptTrade', id: game.trades[0].id });
    assert(b.money === 1300, 'cadeau partiel non taxé');
    game.handle(a.id, { type: 'proposeTrade', to: b.id, offer: { money: 700, props: [], cards: 0 }, request: { money: 10, props: [], cards: 0 } });
    game.handle(b.id, { type: 'acceptTrade', id: game.trades[0].id });
    assert(b.money === 1300 + 700 - 10, 'échange avec contrepartie non taxé');
  }
  console.log('héritage OK');
}
