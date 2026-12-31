import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CLASH_KEYBINDS,
  actionForEventCode,
  bindClashAction,
  codeMatches,
  formatKeyCode,
  sanitizeClashKeybinds,
} from './clashKeybinds';

describe('Clash keybinds (PC)', () => {
  it('ships sensible defaults for every action', () => {
    assert.equal(DEFAULT_CLASH_KEYBINDS.ice, 'KeyG');
    assert.equal(DEFAULT_CLASH_KEYBINDS.jump, 'Space');
    assert.equal(DEFAULT_CLASH_KEYBINDS.push, 'KeyF');
    assert.equal(actionForEventCode(DEFAULT_CLASH_KEYBINDS, 'KeyG'), 'ice');
    assert.equal(actionForEventCode(DEFAULT_CLASH_KEYBINDS, 'Space'), 'jump');
    assert.equal(actionForEventCode(DEFAULT_CLASH_KEYBINDS, 'KeyZ'), null);
  });

  it('formats key codes for display', () => {
    assert.equal(formatKeyCode('KeyG'), 'G');
    assert.equal(formatKeyCode('Digit2'), '2');
    assert.equal(formatKeyCode('Space'), 'Space');
    assert.equal(formatKeyCode('ShiftLeft'), 'L Shift');
    assert.equal(formatKeyCode('ArrowUp'), '↑');
    assert.equal(formatKeyCode('Numpad3'), 'Num 3');
    assert.equal(formatKeyCode(''), '—');
  });

  it('rebinding swaps keys instead of colliding (ice onto push key)', () => {
    const next = bindClashAction(DEFAULT_CLASH_KEYBINDS, 'ice', 'KeyF');
    assert.equal(next.ice, 'KeyF');
    assert.equal(next.push, 'KeyG'); // push inherits the old ice key
    assert.equal(actionForEventCode(next, 'KeyF'), 'ice');
    assert.equal(actionForEventCode(next, 'KeyG'), 'push');
  });

  it('left shift dashes and right shift sprints by default', () => {
    assert.equal(actionForEventCode(DEFAULT_CLASH_KEYBINDS, 'ShiftLeft'), 'dash');
    assert.equal(actionForEventCode(DEFAULT_CLASH_KEYBINDS, 'ShiftRight'), 'run');
    // A lone ShiftLeft binding still matches either Shift key.
    assert.equal(codeMatches('ShiftLeft', 'ShiftRight'), true);
    assert.equal(codeMatches('ShiftRight', 'ShiftLeft'), false);
  });

  it('sanitize merges defaults, rejects reserved codes and resolves duplicates by swap', () => {
    const clean = sanitizeClashKeybinds({ ice: 'KeyT', jump: 'KeyW', bogus: 42 });
    assert.equal(clean.ice, 'KeyT');
    assert.equal(clean.jump, 'Space'); // KeyW is reserved for movement

    // Binding ice onto push's default key swaps them, no collision remains
    const swapped = sanitizeClashKeybinds({ ice: 'KeyF' });
    assert.equal(swapped.ice, 'KeyF');
    assert.equal(swapped.push, 'KeyG');
    assert.equal(actionForEventCode(swapped, 'KeyF'), 'ice');

    assert.deepEqual(sanitizeClashKeybinds(null), DEFAULT_CLASH_KEYBINDS);
    assert.deepEqual(sanitizeClashKeybinds('junk'), DEFAULT_CLASH_KEYBINDS);
  });
});
