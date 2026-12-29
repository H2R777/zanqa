/**
 * Authentic 40-Card Moroccan Ronda Game Engine
 * Deck: Spanish Carta Española (4 suits x 10 ranks: 1..7, 10, 11, 12)
 * Suits order matches the attached reference deck sheet rows 0..3:
 *   row 0 = bastos (Clubs / Zrawat)
 *   row 1 = espadas (Swords / Syouf)
 *   row 2 = oros (Coins / Dhhab)
 *   row 3 = copas (Cups / Koubb)
 */

export type RondaSuit = 'bastos' | 'espadas' | 'oros' | 'copas';
export type RondaRank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 10 | 11 | 12;
export type RondaMatchMode = '1v1' | '2v2' | '4v4' | 'classic' | 'quick';
export type RondaDifficulty = 'easy' | 'normal' | 'sharp';

export const RONDA_SUITS: RondaSuit[] = ['bastos', 'espadas', 'oros', 'copas'];
export const RONDA_RANKS: RondaRank[] = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];

export const RONDA_SUIT_META: Record<
  RondaSuit,
  { name: string; darija: string; color: string; row: number }
> = {
  bastos: { name: 'Clubs', darija: 'Zrawat', color: '#15803d', row: 0 },
  espadas: { name: 'Swords', darija: 'Syouf', color: '#0369a1', row: 1 },
  oros: { name: 'Coins', darija: 'Dhhab', color: '#b45309', row: 2 },
  copas: { name: 'Cups', darija: 'Koubb', color: '#b91c1c', row: 3 },
};

export const RONDA_RANK_LABELS: Record<RondaRank, string> = {
  1: '1',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  10: '10',
  11: '11',
  12: '12',
};

export interface RondaCardData {
  id: string;
  suit: RondaSuit;
  rank: RondaRank;
  /** Sprite sheet row (0..3) and col (0..9) matching IMG_1322 */
  row: number;
  col: number;
}

export interface RondaPlayer {
  id: string;
  name: string;
  team: 0 | 1;
  isBot: boolean;
  hand: RondaCardData[];
  captured: RondaCardData[];
  declaration: RondaDeclaration | null;
}

export interface RondaDeclaration {
  kind: 'ronda' | 'tringa';
  rank: RondaRank;
  playerId: string;
  playerName: string;
  team: 0 | 1;
}

export interface RondaCallout {
  id: string;
  kind: 'ronda' | 'tringa' | 'missa' | 'este' | 'chain' | 'carta';
  title: string;
  subtitle: string;
  team: 0 | 1;
  points: number;
  ts: number;
}

export interface RondaResponseChain {
  rank: RondaRank;
  /** 1 = first response (+5 total), 2+ = counter-response (+10 total) */
  level: number;
  /** Seat forced to play next to answer the capture */
  responderIdx: number;
  /** The capturing card to steal back from the capturer's pile */
  targetCardId: string;
  targetPlayerIdx: number;
}

export interface RondaLastPlay {
  playerId: string;
  playerName: string;
  card: RondaCardData;
  captured: RondaCardData[];
  wasEste: boolean;
  wasMissa: boolean;
  droppedForEste: boolean;
}

export interface RondaGameState {
  mode: RondaMatchMode;
  targetScore: number;
  difficulty: RondaDifficulty;
  phase: 'playing' | 'roundOver' | 'matchOver';
  dealerIndex: number;
  currentTurnIndex: number;
  roundNumber: number;
  dealNumber: number;
  deck: RondaCardData[];
  table: RondaCardData[];
  players: RondaPlayer[];
  /** Team 0 = Player (and seat 2 in 2v2); Team 1 = Opponent(s) */
  scores: [number, number];
  lastCaptureTeam: 0 | 1 | null;
  lastCapturePlayerId: string | null;
  /** Rank just laid down uncaptured by previous player (eligible for Este!) */
  esteRank: RondaRank | null;
  esteOwnerPlayerId: string | null;
  esteChainCount: number;
  /** cardId -> playerId for cards currently on the table (response-chain tracking) */
  tableOwners: Record<string, string>;
  /** Active capture-response chain: the captured card's owner may answer
   *  immediately with the same rank (+5), and the capturer may counter (+10). */
  responseChain: RondaResponseChain | null;
  callouts: RondaCallout[];
  lastPlay: RondaLastPlay | null;
  winnerTeam: 0 | 1 | null;
  roundSummary: {
    cardsCount: [number, number];
    cartaBonus: [number, number];
    roundPoints: [number, number];
  } | null;
  playerCalloutTotals: {
    rondas: number;
    tringas: number;
    missas: number;
    estes: number;
  };
}

let calloutCounter = 1;
function nextCalloutId(): string {
  calloutCounter += 1;
  return `co-${calloutCounter}-${Date.now()}`;
}

export function getRankOrderIndex(rank: RondaRank): number {
  return RONDA_RANKS.indexOf(rank);
}

export function getNextRank(rank: RondaRank): RondaRank | null {
  const idx = RONDA_RANKS.indexOf(rank);
  if (idx === -1 || idx >= RONDA_RANKS.length - 1) return null;
  return RONDA_RANKS[idx + 1];
}

export function createRondaDeck(): RondaCardData[] {
  const deck: RondaCardData[] = [];
  for (let r = 0; r < RONDA_SUITS.length; r += 1) {
    const suit = RONDA_SUITS[r];
    for (let c = 0; c < RONDA_RANKS.length; c += 1) {
      const rank = RONDA_RANKS[c];
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        row: r,
        col: c,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck: RondaCardData[], rng: () => number = Math.random): RondaCardData[] {
  const copy = [...deck];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function detectDeclaration(
  hand: RondaCardData[],
  player: Pick<RondaPlayer, 'id' | 'name' | 'team'>
): RondaDeclaration | null {
  if (hand.length < 2) return null;
  const counts = new Map<RondaRank, number>();
  for (const card of hand) {
    counts.set(card.rank, (counts.get(card.rank) || 0) + 1);
  }
  for (const [rank, count] of counts.entries()) {
    if (count >= 3) {
      return {
        kind: 'tringa',
        rank,
        playerId: player.id,
        playerName: player.name,
        team: player.team,
      };
    }
  }
  for (const [rank, count] of counts.entries()) {
    if (count === 2) {
      return {
        kind: 'ronda',
        rank,
        playerId: player.id,
        playerName: player.name,
        team: player.team,
      };
    }
  }
  return null;
}

/**
 * Evaluates all declarations at the start of a 3-card deal.
 * - Tringa (3 of a kind) beats Ronda (pair) and awards 5 points.
 * - Highest Ronda awards 1 point (on exact tie, awards 1 point to the player next to dealer).
 */
export function resolveDealDeclarations(
  players: RondaPlayer[],
  dealerIndex: number
): { callouts: RondaCallout[]; bonus: [number, number] } {
  const bonus: [number, number] = [0, 0];
  const callouts: RondaCallout[] = [];
  const decls: Array<{ decl: RondaDeclaration; seatOffset: number }> = [];

  for (let i = 0; i < players.length; i += 1) {
    const p = players[i];
    const d = detectDeclaration(p.hand, p);
    p.declaration = d;
    if (d) {
      const seatOffset = (i - dealerIndex - 1 + players.length) % players.length;
      decls.push({ decl: d, seatOffset });
    }
  }

  if (decls.length === 0) return { callouts, bonus };

  const tringas = decls.filter((x) => x.decl.kind === 'tringa');
  if (tringas.length > 0) {
    tringas.sort((a, b) => {
      const rd = getRankOrderIndex(b.decl.rank) - getRankOrderIndex(a.decl.rank);
      return rd !== 0 ? rd : a.seatOffset - b.seatOffset;
    });
    const win = tringas[0].decl;
    bonus[win.team] += 5;
    callouts.push({
      id: nextCalloutId(),
      kind: 'tringa',
      title: 'TRINGA!',
      subtitle: `${win.playerName} · Three ${win.rank}s (+5)`,
      team: win.team,
      points: 5,
      ts: Date.now(),
    });
    return { callouts, bonus };
  }

  const rondas = decls.filter((x) => x.decl.kind === 'ronda');
  rondas.sort((a, b) => {
    const rd = getRankOrderIndex(b.decl.rank) - getRankOrderIndex(a.decl.rank);
    return rd !== 0 ? rd : a.seatOffset - b.seatOffset;
  });
  const win = rondas[0].decl;
  const pts = rondas.length > 1 && getRankOrderIndex(rondas[0].decl.rank) > getRankOrderIndex(rondas[1].decl.rank)
    ? 2
    : 1;
  bonus[win.team] += pts;
  callouts.push({
    id: nextCalloutId(),
    kind: 'ronda',
    title: 'RONDA!',
    subtitle: `${win.playerName} · Pair of ${win.rank}s (+${pts})`,
    team: win.team,
    points: pts,
    ts: Date.now(),
  });
  return { callouts, bonus };
}

/**
 * Given a played card and current table, returns all cards captured using authentic
 * Moroccan Ronda sequence capture: matching rank + consecutive higher ranks (7 -> 10 -> 11 -> 12).
 */
export function findCapturedCards(played: RondaCardData, table: RondaCardData[]): RondaCardData[] {
  const direct = table.find((c) => c.rank === played.rank);
  if (!direct) return [];

  const captured: RondaCardData[] = [direct];
  let cursor: RondaRank | null = getNextRank(played.rank);
  while (cursor !== null) {
    const nextMatch = table.find((c) => c.rank === cursor);
    if (!nextMatch) break;
    captured.push(nextMatch);
    cursor = getNextRank(cursor);
  }
  return captured;
}

export interface RondaSeatInit {
  id?: string;
  name: string;
  isBot: boolean;
}

export function createRondaPlayers(
  mode: RondaMatchMode,
  localName: string,
  opponents?: string[],
  seats?: RondaSeatInit[]
): RondaPlayer[] {
  // Multiplayer: absolute room seats (seat 0 = host, then join order). Every
  // client builds the SAME player list from the shared seat list, so hands,
  // teams and turn order line up across devices. Team alternates by seat.
  if (seats && seats.length >= 2) {
    return seats.map((seat, idx) => ({
      id: seat.id || `p${idx}`,
      name: seat.name || `Player ${idx + 1}`,
      team: (idx % 2 === 0 ? 0 : 1) as 0 | 1,
      isBot: seat.isBot,
      hand: [],
      captured: [],
      declaration: null,
    }));
  }
  const names =
    opponents && opponents.length > 0
      ? opponents
      : ['Amine', 'Salma', 'Mehdi', 'Kenza', 'Hamza', 'Lina', 'Yassine'];
  if (mode === '2v2' || mode === '4v4') {
    return [
      { id: 'p0', name: localName || 'You', team: 0, isBot: false, hand: [], captured: [], declaration: null },
      { id: 'p1', name: names[0] || 'Amine', team: 1, isBot: true, hand: [], captured: [], declaration: null },
      { id: 'p2', name: names[1] || 'Salma', team: 0, isBot: true, hand: [], captured: [], declaration: null },
      { id: 'p3', name: names[2] || 'Mehdi', team: 1, isBot: true, hand: [], captured: [], declaration: null },
    ];
  }
  return [
    { id: 'p0', name: localName || 'You', team: 0, isBot: false, hand: [], captured: [], declaration: null },
    { id: 'p1', name: names[0] || 'Amine', team: 1, isBot: true, hand: [], captured: [], declaration: null },
  ];
}

export function startRondaRound(
  base: {
    mode: RondaMatchMode;
    targetScore: number;
    difficulty: RondaDifficulty;
    players: RondaPlayer[];
    scores: [number, number];
    dealerIndex: number;
    roundNumber: number;
    playerCalloutTotals: RondaGameState['playerCalloutTotals'];
  },
  rng: () => number = Math.random
): RondaGameState {
  const deck = shuffleDeck(createRondaDeck(), rng);
  const players = base.players.map((p) => ({
    ...p,
    hand: [] as RondaCardData[],
    captured: [] as RondaCardData[],
    declaration: null as RondaDeclaration | null,
  }));

  // Opening table: 4 distinct-rank face-up cards (never duplicates)
  const table: RondaCardData[] = [];
  const usedRanks = new Set<RondaRank>();
  for (let i = 0; i < deck.length && table.length < 4; i += 1) {
    if (!usedRanks.has(deck[i].rank)) {
      usedRanks.add(deck[i].rank);
      table.push(deck.splice(i, 1)[0]);
      i -= 1;
    }
  }

  // Deal 3 cards to each player
  for (let c = 0; c < 3; c += 1) {
    for (const p of players) {
      const card = deck.pop();
      if (card) p.hand.push(card);
    }
  }

  const declRes = resolveDealDeclarations(players, base.dealerIndex);
  const scores: [number, number] = [
    base.scores[0] + declRes.bonus[0],
    base.scores[1] + declRes.bonus[1],
  ];
  const playerCalloutTotals = { ...base.playerCalloutTotals };
  for (const co of declRes.callouts) {
    if (co.team === 0) {
      if (co.kind === 'ronda') playerCalloutTotals.rondas += 1;
      if (co.kind === 'tringa') playerCalloutTotals.tringas += 1;
    }
  }

  return {
    mode: base.mode,
    targetScore: base.targetScore,
    difficulty: base.difficulty,
    phase: 'playing',
    dealerIndex: base.dealerIndex,
    currentTurnIndex: (base.dealerIndex + 1) % players.length,
    roundNumber: base.roundNumber,
    dealNumber: 1,
    deck,
    table,
    players,
    scores,
    lastCaptureTeam: null,
    lastCapturePlayerId: null,
    esteRank: null,
    esteOwnerPlayerId: null,
    esteChainCount: 0,
    tableOwners: {},
    responseChain: null,
    callouts: declRes.callouts,
    lastPlay: null,
    winnerTeam: null,
    roundSummary: null,
    playerCalloutTotals,
  };
}

export function createNewRondaGame(opts: {
  mode: RondaMatchMode;
  targetScore?: number;
  difficulty?: RondaDifficulty;
  localName?: string;
  opponents?: string[];
  seats?: RondaSeatInit[];
  rng?: () => number;
}): RondaGameState {
  const target = opts.targetScore ?? (opts.mode === 'quick' ? 15 : 21);
  const players = createRondaPlayers(opts.mode, opts.localName || 'You', opts.opponents, opts.seats);
  return startRondaRound(
    {
      mode: opts.mode,
      targetScore: target,
      difficulty: opts.difficulty || 'normal',
      players,
      scores: [0, 0],
      dealerIndex: players.length - 1,
      roundNumber: 1,
      playerCalloutTotals: { rondas: 0, tringas: 0, missas: 0, estes: 0 },
    },
    opts.rng
  );
}

/**
 * Plays one card from the active player's hand, updates table, captures,
 * Este / Missa / Chain bonuses, deals next 3 cards if empty, and checks end of round/match.
 */
export function playRondaCard(state: RondaGameState, cardId: string): RondaGameState {
  if (state.phase !== 'playing') return state;
  const pIdx = state.currentTurnIndex;
  const player = state.players[pIdx];
  const cardIdx = player.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return state;

  const players = state.players.map((p) => ({
    ...p,
    hand: [...p.hand],
    captured: [...p.captured],
  }));
  const actor = players[pIdx];
  const played = actor.hand.splice(cardIdx, 1)[0];
  let table = [...state.table];
  const scores: [number, number] = [state.scores[0], state.scores[1]];
  const newCallouts: RondaCallout[] = [];
  const totals = { ...state.playerCalloutTotals };

  let captured = findCapturedCards(played, table);
  const chain = state.responseChain;
  const isResponseTurn = !!chain && chain.responderIdx === pIdx;
  let responseChainNext: RondaResponseChain | null = null;
  let nextTurnIndex = (pIdx + 1) % players.length;
  let tableOwners: Record<string, string> = { ...(state.tableOwners ?? {}) };
  let lastCaptureTeam = state.lastCaptureTeam;
  let lastCapturePlayerId = state.lastCapturePlayerId;
  let esteRank: RondaRank | null = null;
  let esteOwnerPlayerId: string | null = null;
  let esteChainCount = state.esteChainCount;
  let wasEste = false;
  let wasMissa = false;
  let droppedForEste = false;

  // RESPONSE CAPTURE (الرد): the forced responder played the same rank as
  // the card that was captured from them — steal the capturer's card back
  // from their pile. First response totals +5, counter-response +10.
  let responseCapture = false;
  if (isResponseTurn && chain && played.rank === chain.rank) {
    const targetPlayer = players[chain.targetPlayerIdx];
    const targetIdx = targetPlayer
      ? targetPlayer.captured.findIndex((c) => c.id === chain.targetCardId)
      : -1;
    if (targetPlayer && targetIdx >= 0) {
      responseCapture = true;
      const [targetCard] = targetPlayer.captured.splice(targetIdx, 1);
      actor.captured.push(played, targetCard);
      captured = [targetCard];
      lastCaptureTeam = actor.team;
      lastCapturePlayerId = actor.id;
      const targetTotal = chain.level >= 2 ? 10 : 5;
      const bonusPts = Math.max(0, targetTotal - 2);
      scores[actor.team] += bonusPts;
      newCallouts.push({
        id: nextCalloutId(),
        kind: 'chain',
        title: chain.level >= 2 ? 'COUNTER +10!' : 'RESPONSE +5!',
        subtitle: `${actor.name} answered rank ${played.rank} (+${targetTotal})`,
        team: actor.team,
        points: targetTotal,
        ts: Date.now(),
      });
      if (targetPlayer.hand.some((c) => c.rank === chain.rank)) {
        responseChainNext = {
          rank: chain.rank,
          level: chain.level + 1,
          responderIdx: chain.targetPlayerIdx,
          targetCardId: played.id,
          targetPlayerIdx: pIdx,
        };
        nextTurnIndex = chain.targetPlayerIdx;
      }
    }
  }

  const isLastCardOfDeck =
    state.deck.length === 0 && players.every((p) => p.hand.length === 0);

  if (responseCapture) {
    // Response steal-back resolved above; table and Este state untouched.
  } else if (captured.length > 0) {
    const capIds = new Set(captured.map((c) => c.id));
    table = table.filter((c) => !capIds.has(c.id));
    captured.forEach((c) => {
      delete tableOwners[c.id];
    });
    actor.captured.push(played, ...captured);
    lastCaptureTeam = actor.team;
    lastCapturePlayerId = actor.id;

    // Check Este (matching the exact card the previous player just dropped uncaptured!)
    if (
      state.esteRank !== null &&
      played.rank === state.esteRank &&
      state.esteOwnerPlayerId !== actor.id
    ) {
      wasEste = true;
      esteChainCount += 1;
      const estePts = esteChainCount >= 2 ? 2 : 1;
      scores[actor.team] += estePts;
      if (actor.team === 0) totals.estes += 1;
      newCallouts.push({
        id: nextCalloutId(),
        kind: 'este',
        title: esteChainCount >= 2 ? `ESTE x${esteChainCount}!` : 'ESTE!',
        subtitle: `${actor.name} slapped rank ${played.rank} (+${estePts})`,
        team: actor.team,
        points: estePts,
        ts: Date.now(),
      });
    } else {
      esteChainCount = 0;
    }

    // Long chain visual callout (3+ cards captured at once)
    if (captured.length >= 3) {
      newCallouts.push({
        id: nextCalloutId(),
        kind: 'chain',
        title: `CHAIN x${captured.length + 1}!`,
        subtitle: `${actor.name} swept ${captured.length + 1} cards`,
        team: actor.team,
        points: 0,
        ts: Date.now(),
      });
    }

    // Check Missa / Chkobba (clearing entire table except final card of the deck)
    if (table.length === 0 && !isLastCardOfDeck) {
      wasMissa = true;
      scores[actor.team] += 1;
      if (actor.team === 0) totals.missas += 1;
      newCallouts.push({
        id: nextCalloutId(),
        kind: 'missa',
        title: 'MISSA!',
        subtitle: `${actor.name} cleared the table (+1)`,
        team: actor.team,
        points: 1,
        ts: Date.now(),
      });
    }

    // Start a RESPONSE chain: if the owner of the matched card still holds
    // the same rank, they get the very next play to capture it back (+5),
    // and the capturer may counter (+10) if they also hold the rank.
    const matchedOwnerId = (state.tableOwners ?? {})[captured[0].id];
    const matchedOwnerIdx = matchedOwnerId
      ? players.findIndex((pl) => pl.id === matchedOwnerId)
      : -1;
    if (
      matchedOwnerIdx >= 0 &&
      matchedOwnerIdx !== pIdx &&
      players[matchedOwnerIdx].team !== actor.team &&
      players[matchedOwnerIdx].hand.some((c) => c.rank === played.rank)
    ) {
      responseChainNext = {
        rank: played.rank,
        level: 1,
        responderIdx: matchedOwnerIdx,
        targetCardId: played.id,
        targetPlayerIdx: pIdx,
      };
      nextTurnIndex = matchedOwnerIdx;
    }
  } else {
    // Card stays on table — eligible for opponent's Este on the very next turn!
    table.push(played);
    tableOwners[played.id] = actor.id;
    esteRank = played.rank;
    esteOwnerPlayerId = actor.id;
    esteChainCount = 0;
    droppedForEste = true;
  }

  let deck = [...state.deck];
  let dealNumber = state.dealNumber;
  let phase: RondaGameState['phase'] = 'playing';
  let winnerTeam: 0 | 1 | null = null;
  let roundSummary: RondaGameState['roundSummary'] = null;
  const allHandsEmpty = players.every((p) => p.hand.length === 0);

  if (allHandsEmpty) {
    if (deck.length >= players.length * 3) {
      // Deal next 3 cards to every player
      for (let c = 0; c < 3; c += 1) {
        for (const p of players) {
          const nextCard = deck.pop();
          if (nextCard) p.hand.push(nextCard);
        }
      }
      dealNumber += 1;
      const declRes = resolveDealDeclarations(players, state.dealerIndex);
      scores[0] += declRes.bonus[0];
      scores[1] += declRes.bonus[1];
      for (const co of declRes.callouts) {
        if (co.team === 0) {
          if (co.kind === 'ronda') totals.rondas += 1;
          if (co.kind === 'tringa') totals.tringas += 1;
        }
      }
      newCallouts.push(...declRes.callouts);
    } else {
      // End of round: sweep remaining table cards to last capturer
      if (table.length > 0 && lastCapturePlayerId) {
        const winner = players.find((p) => p.id === lastCapturePlayerId) || players[0];
        winner.captured.push(...table);
        table = [];
        tableOwners = {};
      }
      const c0 = players
        .filter((p) => p.team === 0)
        .reduce((sum, p) => sum + p.captured.length, 0);
      const c1 = players
        .filter((p) => p.team === 1)
        .reduce((sum, p) => sum + p.captured.length, 0);
      const cartaBonus: [number, number] = [
        Math.max(0, c0 - 20),
        Math.max(0, c1 - 20),
      ];
      scores[0] += cartaBonus[0];
      scores[1] += cartaBonus[1];

      if (cartaBonus[0] > 0 || cartaBonus[1] > 0) {
        const bt: 0 | 1 = cartaBonus[0] >= cartaBonus[1] ? 0 : 1;
        newCallouts.push({
          id: nextCalloutId(),
          kind: 'carta',
          title: 'CARTA BONUS',
          subtitle: `Team ${bt + 1} captured ${bt === 0 ? c0 : c1} cards (+${cartaBonus[bt]})`,
          team: bt,
          points: cartaBonus[bt],
          ts: Date.now(),
        });
      }

      roundSummary = {
        cardsCount: [c0, c1],
        cartaBonus,
        roundPoints: [
          scores[0] - state.scores[0],
          scores[1] - state.scores[1],
        ],
      };

      if (scores[0] >= state.targetScore || scores[1] >= state.targetScore) {
        if (scores[0] !== scores[1]) {
          phase = 'matchOver';
          winnerTeam = scores[0] > scores[1] ? 0 : 1;
        } else {
          phase = 'roundOver';
        }
      } else {
        phase = 'roundOver';
      }
    }
  }

  return {
    ...state,
    phase,
    deck,
    table,
    players,
    scores,
    dealNumber,
    currentTurnIndex: nextTurnIndex,
    lastCaptureTeam,
    lastCapturePlayerId,
    esteRank,
    esteOwnerPlayerId,
    esteChainCount,
    tableOwners,
    responseChain: responseChainNext,
    callouts: [...newCallouts, ...state.callouts].slice(0, 6),
    lastPlay: {
      playerId: actor.id,
      playerName: actor.name,
      card: played,
      captured,
      wasEste,
      wasMissa,
      droppedForEste,
    },
    winnerTeam,
    roundSummary,
    playerCalloutTotals: totals,
  };
}

/**
 * Smart Moroccan Ronda AI bot selector.
 * Prioritizes Este slaps, Missa sweeps, and long consecutive capture chains.
 */
export function chooseBotCardId(state: RondaGameState): string | null {
  const bot = state.players[state.currentTurnIndex];
  if (!bot || bot.hand.length === 0) return null;
  if (state.responseChain && state.responseChain.responderIdx === state.currentTurnIndex) {
    const responseCard = bot.hand.find((c) => c.rank === state.responseChain!.rank);
    if (responseCard) return responseCard.id;
  }
  if (state.difficulty === 'easy') {
    const captureMove = bot.hand.find((c) => findCapturedCards(c, state.table).length > 0);
    return (captureMove || bot.hand[0]).id;
  }

  let bestCard = bot.hand[0];
  let bestScore = -999;

  for (const card of bot.hand) {
    const caps = findCapturedCards(card, state.table);
    let score = 0;

    if (caps.length > 0) {
      score += 12 + caps.length * 6;
      if (state.esteRank !== null && card.rank === state.esteRank && state.esteOwnerPlayerId !== bot.id) {
        score += 35; // High priority Este slap!
      }
      if (caps.length === state.table.length) {
        score += 28; // Missa sweep!
      }
    } else {
      // Avoid throwing cards that extend an existing table chain if sharper bot
      if (state.difficulty === 'sharp') {
        const lowerNeighbor = getRankOrderIndex(card.rank) > 0 && state.table.some((t) => getRankOrderIndex(t.rank) === getRankOrderIndex(card.rank) - 1);
        if (lowerNeighbor) score -= 4;
      }
      // Slight preference to shed higher ranks safely
      score += getRankOrderIndex(card.rank) * 0.25;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCard = card;
    }
  }

  return bestCard.id;
}

export function getTeamCardCount(state: RondaGameState, team: 0 | 1): number {
  return state.players
    .filter((p) => p.team === team)
    .reduce((acc, p) => acc + p.captured.length, 0);
}
