EXTERNAL CHARACTER (optional) — RoomShot FBX/GLB support
=========================================================
Drop ONE file here (same base name):
  character.glb   (preferred — smaller, faster)
  character.fbx   (works too, via FBXLoader)

When present, Clash (RoomShot) rigs are built from this model and animated
with AnimationMixer clips. If absent, the procedural rigs are used.

Animation clip names are matched loosely (case-insensitive contains):
  idle/stand  run/sprint/walk  jump  fall  crouch  shoot/aim/fire
  death/die/knock  hit/hurt
Missing clips fall back (run->idle, shoot->run, death->idle...).
If the file has a single clip it is used as idle.

Tips for export (Blender/Mixamo):
- Embed textures/media in the file when exporting FBX.
- Turn OFF root motion (in-place animations): movement comes from code.
- Keep it light for phones (< ~80k triangles, 1-2k textures).
- Model should face +Z in three.js convention; height/units are
  auto-normalized to 1.85m with feet on the ground.
- The weapon attaches to the bone whose name contains "hand"
  (right hand preferred). Tune offsets in createExternalRig if needed.

Deployed files (merged by agent, Dec 2026):
  character-male.glb   (Ch44 skin + Idle/Run/Jump/Crouch/Shoot/Death)
  character-female.glb (Ch47 skin + same clips)
Both are visible to every player in the lobby and in RoomShot.
Salma uses the female model; Youssef/Mehdi/Amine use the male model.
