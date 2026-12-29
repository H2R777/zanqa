import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseBotCardId,
  createNewRondaGame,
  createRondaDeck,
  detectDeclaration,
  findCapturedCards,
  playRondaCard,
  type RondaCardData,
} from './rondaEngine.ts';

function card(suit: RondaCardData['suit'], rank: RondaCardData['rank']): RondaCardData {
  const rowMap = { bastos: 0, espadas: 1, oros: 2, copas: 3 };
  const ranks = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
  return { id: `${suit}-${rank}`, suit, rank, row: rowMap[suit], col: ranks.indexOf(rank) };
}

describe('Moroccan Ronda Engine', () => {
  it('builds a full authentic 40-card Spanish deck with ranks 1..7, 10, 11, 12', () => {
    const deck = createRondaDeck();
    assert.equal(deck.length, 40);
    const ids = new Set(deck.map((c) => c.id));
    assert.equal(ids.size, 40);
    assert.ok(!deck.some((c) => (c.rank as number) === 8 || (c.rank as number) === 9));
  });

  it('starts opening deal with 4 distinct table ranks and 3 cards per player', () => {
    const game = createNewRondaGame({ mode: '1v1', localName: 'You' });
    assert.equal(game.table.length, 4);
    assert.equal(new Set(game.table.map((c) => c.rank)).size, 4);
    assert.equal(game.players.length, 2);
    assert.equal(game.players[0].hand.length, 3);
    assert.equal(game.players[1].hand.length, 3);
    assert.equal(game.deck.length, 30);

    const g2v2 = createNewRondaGame({ mode: '2v2', localName: 'You' });
    assert.equal(g2v2.players.length, 4);
    assert.equal(g2v2.deck.length, 24);

    const g4v4 = createNewRondaGame({ mode: '4v4', localName: 'You' });
    assert.equal(g4v4.mode, '4v4');
    assert.equal(g4v4.players.length, 4);
    assert.equal(g4v4.table.length, 4);
    assert.equal(g4v4.deck.length, 24);
  });

  it('detects Ronda (pair) and Tringa (three of a kind) accurately', () => {
    const p = { id: 'p0', name: 'Zanqa', team: 0 as const };
    const rondaHand = [card('oros', 7), card('copas', 7), card('bastos', 3)];
    assert.equal(detectDeclaration(rondaHand, p)?.kind, 'ronda');
    assert.equal(detectDeclaration(rondaHand, p)?.rank, 7);

    const tringaHand = [card('oros', 12), card('copas', 12), card('espadas', 12)];
    assert.equal(detectDeclaration(tringaHand, p)?.kind, 'tringa');
    assert.equal(detectDeclaration(tringaHand, p)?.rank, 12);

    const plainHand = [card('oros', 1), card('copas', 4), card('bastos', 10)];
    assert.equal(detectDeclaration(plainHand, p), null);
  });

  it('captures consecutive Spanish deck sequences including 7 -> 10 -> 11 -> 12', () => {
    const table = [card('bastos', 6), card('oros', 7), card('copas', 10), card('espadas', 11)];
    const caps = findCapturedCards(card('espadas', 6), table);
    assert.deepEqual(
      caps.map((c) => c.rank),
      [6, 7, 10, 11]
    );
    assert.deepEqual(findCapturedCards(card('oros', 2), table), []);
  });

  it('awards Este when slapping previous dropped card and Missa when clearing table', () => {
    const base = createNewRondaGame({ mode: '1v1', localName: 'You' });
    const forced = {
      ...base,
      currentTurnIndex: 0,
      table: [card('bastos', 2)],
      scores: [0, 0] as [number, number],
      esteRank: null,
      esteOwnerPlayerId: null,
      esteChainCount: 0,
      players: [
        { ...base.players[0], hand: [card('oros', 5), card('copas', 1), card('bastos', 4)], captured: [] },
        { ...base.players[1], hand: [card('espadas', 5), card('oros', 2), card('copas', 6)], captured: [] },
      ],
    };
    // Player 0 drops 5 (no capture)
    const afterDrop = playRondaCard(forced, 'oros-5');
    assert.equal(afterDrop.esteRank, 5);
    assert.equal(afterDrop.lastPlay?.droppedForEste, true);

    // Player 1 immediately slaps 5 -> triggers ESTE (+1)!
    const afterEste = playRondaCard(afterDrop, 'espadas-5');
    assert.equal(afterEste.lastPlay?.wasEste, true);
    assert.equal(afterEste.scores[1], 1);

    // Now clear the last card (2) on table with Player 0 holding 2 -> triggers MISSA (+1)!
    const setupMissa = {
      ...afterEste,
      currentTurnIndex: 0,
      table: [card('bastos', 2)],
      players: [
        { ...afterEste.players[0], hand: [card('oros', 2), card('copas', 3)] },
        { ...afterEste.players[1], hand: [card('copas', 6)] },
      ],
    };
    const afterMissa = playRondaCard(setupMissa, 'oros-2');
    assert.equal(afterMissa.lastPlay?.wasMissa, true);
    assert.equal(afterMissa.table.length, 0);
    assert.equal(afterMissa.scores[0], 1);
  });

  it('response chain: captured owner answers same rank for +5, capturer counters for +10', () => {
    const base = createNewRondaGame({ mode: '1v1', localName: 'You' });
    const forced = {
      ...base,
      currentTurnIndex: 0,
      table: [] as RondaCardData[],
      tableOwners: {},
      responseChain: null,
      scores: [0, 0] as [number, number],
      esteRank: null,
      esteOwnerPlayerId: null,
      esteChainCount: 0,
      players: [
        { ...base.players[0], hand: [card('oros', 5), card('espadas', 5), card('copas', 1)], captured: [] },
        { ...base.players[1], hand: [card('copas', 5), card('bastos', 5), card('oros', 3)], captured: [] },
      ],
    };
    // P0 drops 5, P1 captures it. P0 still holds a 5 -> response owed (+5).
    const afterDrop = playRondaCard(forced, 'oros-5');
    const afterCapture = playRondaCard(afterDrop, 'copas-5');
    assert.equal(afterCapture.responseChain?.level, 1);
    assert.equal(afterCapture.responseChain?.responderIdx, 0);
    assert.equal(afterCapture.currentTurnIndex, 0);
    const scoreBeforeResponse = afterCapture.scores[0];
    // P0 answers with the other 5 -> steals copas-5 back (+3 bonus, 5 total for the hit)
    const afterResponse = playRondaCard(afterCapture, 'espadas-5');
    assert.ok(afterResponse.players[0].captured.some((c) => c.id === 'copas-5'));
    assert.ok(!afterResponse.players[1].captured.some((c) => c.id === 'copas-5'));
    assert.equal(afterResponse.scores[0] - scoreBeforeResponse, 3);
    // P1 still holds a 5 -> counter-response owed (+10 total for the hit)
    assert.equal(afterResponse.responseChain?.level, 2);
    assert.equal(afterResponse.responseChain?.responderIdx, 1);
    assert.equal(afterResponse.currentTurnIndex, 1);
    const scoreBeforeCounter = afterResponse.scores[1];
    const afterCounter = playRondaCard(afterResponse, 'bastos-5');
    assert.ok(afterCounter.players[1].captured.some((c) => c.id === 'espadas-5'));
    assert.equal(afterCounter.scores[1] - scoreBeforeCounter, 8);
    assert.equal(afterCounter.responseChain, null);
  });

  it('bot prioritizes Este slaps and Missa sweeps over plain discards', () => {
    const base = createNewRondaGame({ mode: '1v1', difficulty: 'sharp' });
    const botState = {
      ...base,
      currentTurnIndex: 1,
      esteRank: 7 as const,
      esteOwnerPlayerId: 'p0',
      table: [card('oros', 7)],
      players: [
        base.players[0],
        { ...base.players[1], hand: [card('bastos', 1), card('copas', 7), card('espadas', 12)] },
      ],
    };
    assert.equal(chooseBotCardId(botState), 'copas-7');
  });

  it('shared seats + seeded rng deal identical games on every client', () => {
    const makeRng = (seed: number) => {
      let a = seed | 0;
      return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };
    const seats = [
      { id: 'peer-host', name: 'Host', isBot: false },
      { id: 'peer-guest', name: 'Guest', isBot: false },
    ];
    const deal = (localName: string) =>
      createNewRondaGame({ mode: '1v1', localName, seats, rng: makeRng(4242) });
    const hostView = deal('Host');
    const guestView = deal('Guest');
    // Absolute seats are identical regardless of who is local.
    assert.deepEqual(
      hostView.players.map((p) => [p.id, p.name, p.team, p.isBot]),
      guestView.players.map((p) => [p.id, p.name, p.team, p.isBot])
    );
    // Same seed -> same table and same hands everywhere.
    assert.deepEqual(
      hostView.table.map((c) => c.id),
      guestView.table.map((c) => c.id)
    );
    assert.deepEqual(
      hostView.players.map((p) => p.hand.map((c) => c.id)),
      guestView.players.map((p) => p.hand.map((c) => c.id))
    );
    assert.equal(hostView.currentTurnIndex, guestView.currentTurnIndex);
  });
});
