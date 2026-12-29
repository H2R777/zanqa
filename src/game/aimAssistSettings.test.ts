import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getAimAssistParams,
  sanitizeAimAssistLevel,
} from './aimAssistSettings';

describe('Aim assist settings', () => {
  it('Off returns null; levels get stronger cone + blend', () => {
    assert.equal(getAimAssistParams(0, false), null);
    const low = getAimAssistParams(1, false)!;
    const std = getAimAssistParams(2, false)!;
    const strong = getAimAssistParams(3, false)!;
    assert.ok(low.coneRad < std.coneRad && std.coneRad < strong.coneRad);
    assert.ok(low.blend < std.blend && std.blend < strong.blend);
    // Shots near the enemy snap most of the way to the chest at Standard+
    assert.ok(std.blend >= 0.7, `standard blend=${std.blend}`);
  });

  it('ADS narrows the cone but keeps most of the blend', () => {
    const hip = getAimAssistParams(2, false)!;
    const ads = getAimAssistParams(2, true)!;
    assert.ok(ads.coneRad < hip.coneRad);
    assert.ok(ads.blend > hip.blend * 0.8);
  });

  it('sanitizes levels with Standard as default', () => {
    assert.equal(sanitizeAimAssistLevel(0), 0);
    assert.equal(sanitizeAimAssistLevel(3), 3);
    assert.equal(sanitizeAimAssistLevel('1'), 1);
    assert.equal(sanitizeAimAssistLevel(99), 2);
    assert.equal(sanitizeAimAssistLevel(undefined), 2);
  });
});
