import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASH_HUD_CONTROL_IDS,
  applyHudDragDelta,
  clampClashControlConfig,
  createClashHudPreset,
  sanitizeClashHudLayout,
} from './clashHudLayout.ts';

test('createClashHudPreset returns valid bounded controls for all presets', () => {
  for (const preset of ['classic', 'claw3', 'leftHand'] as const) {
    const layout = createClashHudPreset(preset);
    assert.equal(layout.preset, preset);
    for (const id of CLASH_HUD_CONTROL_IDS) {
      const cfg = layout.controls[id];
      assert.ok(cfg.xPct >= 4 && cfg.xPct <= 96, `${preset}.${id}.xPct out of bounds`);
      assert.ok(cfg.yPct >= 8 && cfg.yPct <= 94, `${preset}.${id}.yPct out of bounds`);
      assert.ok(cfg.scale >= 0.6 && cfg.scale <= 1.65, `${preset}.${id}.scale out of bounds`);
      assert.ok(cfg.opacity >= 0.25 && cfg.opacity <= 1, `${preset}.${id}.opacity out of bounds`);
    }
  }
  const classic = createClashHudPreset('classic');
  const left = createClashHudPreset('leftHand');
  assert.ok(classic.controls.joystick.xPct < 30);
  assert.ok(left.controls.joystick.xPct > 70);
  assert.ok(classic.controls.fire.xPct > 70);
  assert.ok(left.controls.fire.xPct < 30);
});

test('applyHudDragDelta translates pixel movement into clamped percentage coordinates', () => {
  const origin = { xPct: 50, yPct: 50, scale: 1, opacity: 0.9 };
  const moved = applyHudDragDelta(origin, 100, -50, 1000, 500);
  assert.equal(moved.xPct, 60);
  assert.equal(moved.yPct, 40);
  assert.equal(moved.scale, 1);
  assert.equal(moved.opacity, 0.9);

  // Clamps to safe screen margins even on huge drag
  const clamped = applyHudDragDelta(origin, 5000, -5000, 800, 400);
  assert.equal(clamped.xPct, 96);
  assert.equal(clamped.yPct, 8);

  // Guards against zero container dimensions
  const safe = applyHudDragDelta(origin, 0, 0, 0, 0);
  assert.equal(safe.xPct, 50);
  assert.equal(safe.yPct, 50);
});

test('sanitizeClashHudLayout clamps out-of-range values and rejects invalid input', () => {
  const fallback = createClashHudPreset('classic');
  assert.deepEqual(sanitizeClashHudLayout(null), fallback);
  assert.deepEqual(sanitizeClashHudLayout('bad'), fallback);

  const sanitized = sanitizeClashHudLayout({
    preset: 'bogus',
    lookSens: 99,
    adsSens: -5,
    controls: {
      fire: { xPct: 200, yPct: -10, scale: 5, opacity: 0.01 },
      jump: { xPct: Number.NaN, yPct: 45, scale: 1.2, opacity: 0.8 },
    },
  });
  assert.equal(sanitized.preset, 'classic');
  assert.equal(sanitized.lookSens, 2);
  assert.equal(sanitized.adsSens, 0.3);
  assert.equal(sanitized.controls.fire.xPct, 96);
  assert.equal(sanitized.controls.fire.yPct, 8);
  assert.equal(sanitized.controls.fire.scale, 1.65);
  assert.equal(sanitized.controls.fire.opacity, 0.25);
  assert.equal(sanitized.controls.jump.xPct, fallback.controls.jump.xPct);
  assert.equal(sanitized.controls.jump.yPct, 45);
});

test('clampClashControlConfig rounds cleanly without mutating fallback', () => {
  const fb = { xPct: 20, yPct: 80, scale: 1, opacity: 0.9 };
  const res = clampClashControlConfig({ xPct: 33.333, scale: 1.2345 }, fb);
  assert.equal(res.xPct, 33.3);
  assert.equal(res.scale, 1.23);
  assert.equal(fb.xPct, 20);
});

test('sanitize fills run control and joyMode defaults for older saves', () => {
  const dflt = sanitizeClashHudLayout(null);
  assert.equal(dflt.joyMode, 'floating');
  assert.ok(dflt.controls.run);
  assert.equal(sanitizeClashHudLayout({ joyMode: 'fixed' }).joyMode, 'fixed');
  assert.equal(sanitizeClashHudLayout({ joyMode: 'spinning' }).joyMode, 'floating');
  for (const preset of ['classic', 'claw3', 'leftHand'] as const) {
    assert.ok(createClashHudPreset(preset).controls.run, `${preset} has a run control`);
    assert.equal(createClashHudPreset(preset).joyMode, 'floating');
  }
});
