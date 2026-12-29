import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIGNAL_TTL_MS,
  buildIceServers,
  classifyMicError,
  describeVoiceError,
  inspectAudioTracks,
  isUsableSignal,
  shouldInitiateOffer,
} from './voice';

test('shouldInitiateOffer is deterministic and prevents glare', () => {
  assert.equal(shouldInitiateOffer('alice', 'bob'), true);
  assert.equal(shouldInitiateOffer('bob', 'alice'), false);
  assert.equal(shouldInitiateOffer('same', 'same'), false);
  assert.equal(shouldInitiateOffer('', 'bob'), false);
});

test('classifyMicError maps DOMException names to structured codes', () => {
  assert.equal(classifyMicError({ name: 'NotAllowedError', message: 'Permission denied' }), 'PERMISSION_DENIED');
  assert.equal(classifyMicError({ name: 'PermissionDeniedError' }), 'PERMISSION_DENIED');
  assert.equal(classifyMicError({ name: 'SecurityError' }), 'PERMISSION_DENIED');
  assert.equal(classifyMicError({ name: 'NotFoundError', message: 'Requested device not found' }), 'NO_AUDIO_TRACK');
  assert.equal(classifyMicError({ name: 'NotReadableError' }), 'NO_AUDIO_TRACK');
  assert.equal(classifyMicError(null), 'NO_AUDIO_TRACK');
});

test('inspectAudioTracks detects missing, ended, system-muted, and app-muted tracks', () => {
  assert.equal(inspectAudioTracks([]).hasLiveTrack, false);
  assert.equal(inspectAudioTracks([{ readyState: 'ended', muted: false, enabled: true }]).allEnded, true);

  const sysMuted = inspectAudioTracks([{ readyState: 'live', muted: true, enabled: true, label: 'Headset Mic' }]);
  assert.equal(sysMuted.hasLiveTrack, true);
  assert.equal(sysMuted.mutedBySystem, true);
  assert.equal(sysMuted.disabledByApp, false);
  assert.equal(sysMuted.label, 'Headset Mic');

  const appMuted = inspectAudioTracks([{ readyState: 'live', muted: false, enabled: false }]);
  assert.equal(appMuted.hasLiveTrack, true);
  assert.equal(appMuted.disabledByApp, true);
});

test('isUsableSignal enforces room match and signal TTL', () => {
  const now = 1_000_000;
  assert.deepEqual(isUsableSignal('ZNQ4', 'ZNQ4', now - 5_000, now), { ok: true });
  assert.deepEqual(isUsableSignal('znq4', 'ZNQ4', now - 5_000, now), { ok: true });
  assert.deepEqual(isUsableSignal('ABCD', 'ZNQ4', now - 5_000, now), { ok: false, reason: 'ROOM_MISMATCH' });
  assert.deepEqual(isUsableSignal('ZNQ4', 'ZNQ4', now - SIGNAL_TTL_MS - 1, now), { ok: false, reason: 'STALE' });
});

test('buildIceServers includes STUN defaults and optional TURN config', () => {
  const defaultList = buildIceServers();
  assert.ok(defaultList.length >= 2);
  const withTurn = buildIceServers({
    turnUrl: 'turn:relay.example.com:3478,turns:relay.example.com:5349',
    turnUsername: 'user',
    turnCredential: 'pass',
  });
  assert.equal(withTurn.length, defaultList.length + 1);
  assert.deepEqual(withTurn[withTurn.length - 1].urls, [
    'turn:relay.example.com:3478',
    'turns:relay.example.com:5349',
  ]);
});

test('describeVoiceError provides distinct clear messages for every code', () => {
  assert.match(describeVoiceError('PERMISSION_DENIED'), /permission/i);
  assert.match(describeVoiceError('NO_AUDIO_TRACK'), /microphone/i);
  assert.match(describeVoiceError('TRACK_MUTED'), /muted/i);
  assert.match(describeVoiceError('ICE_FAILED'), /firewall|NAT/i);
  assert.match(describeVoiceError('ROOM_MISMATCH'), /room/i);
  assert.match(describeVoiceError('AUTOPLAY_BLOCKED'), /voice audio/i);
  assert.match(describeVoiceError('WEBRTC_UNSUPPORTED'), /WebRTC/i);
});
