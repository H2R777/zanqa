import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RONDA_RANKS, RONDA_SUITS } from './rondaEngine';
import {
  CARD_ASSET_MANIFEST,
  RONDA_SPRITE_SHEET_URL,
  getAllPreloadAssetUrls,
  getCardAssetSource,
  getMissingCardKeys,
  getRondaCardAssetKey,
} from './rondaCardAssets';

test('all 40 deck keys resolve to either an individual PNG or the sprite fallback', () => {
  assert.equal(RONDA_SUITS.length * RONDA_RANKS.length, 40);
  for (const suit of RONDA_SUITS) {
    for (const rank of RONDA_RANKS) {
      const src = getCardAssetSource({ suit, rank });
      assert.ok(src.url.startsWith('/assets/aistudio/'), `Bad URL for ${suit}-${rank}: ${src.url}`);
      if (src.mode === 'individual') {
        assert.match(src.url, /\.png$/);
      } else {
        assert.equal(src.url, RONDA_SPRITE_SHEET_URL);
      }
    }
  }
});

test('all manifest PNG files and fallback sprite sheet exist in public/', () => {
  const urls = getAllPreloadAssetUrls();
  assert.ok(urls.length >= 40, `Expected 39 PNGs + 1 sprite sheet, got ${urls.length}`);

  for (const url of urls) {
    const diskPath = path.join(process.cwd(), 'public', url.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Missing asset on disk: ${diskPath}`);
  }
});

test('only bastos-12 falls back to sprite sheet while the other 39 cards use custom PNGs', () => {
  const missing = getMissingCardKeys();
  assert.deepEqual(missing, ['bastos-12']);
  assert.equal(Object.keys(CARD_ASSET_MANIFEST).length, 39);
  assert.equal(getRondaCardAssetKey('oros', 12), 'oros-12');
});
