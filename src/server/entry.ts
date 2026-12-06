// What the `goc` edge function needs from the game: the same race engine and field builder the
// phones run (so the server's replay matches them exactly), and the same kennel rules, so the
// server can keep the real copy of every online kennel (docs/ONLINE.md).
export { buildRoomSetup, sanitizeInputs, MAX_OWNERS } from '../sim/multiplayer';
export { runRace } from '../sim/race';
export { gameData } from '../data/index';
export { channelSeedFor, channelSlotsIn, entryFromKennel, newOnlineKennel, onlineRoomsIn, parseSync, syncKennel } from './kennelServer';
export { slotTimes } from '../game/channel';
