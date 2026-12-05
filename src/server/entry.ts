// What the `goc` edge function needs from the game: the same race engine and
// field builder the phones run, so the server's replay matches them exactly.
export { buildRoomSetup, sanitizeInputs, MAX_OWNERS } from '../sim/multiplayer';
export { runRace } from '../sim/race';
export { gameData } from '../data/index';
