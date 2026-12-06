// Single entry point for all configurable game data. The sim never imports JSON
// directly; it receives a GameData object so tests and the future server can
// inject alternative balance tables.
import physics from './physics.json';
import runningStyles from './runningStyles.json';
import personalities from './personalities.json';
import controls from './controls.json';
import tracks from './tracks.json';
import surfaces from './surfaces.json';
import jackets from './jackets.json';
import names from './names.json';
import coats from './coats.json';
import weather from './weather.json';
import type { GameData } from '../sim/types';

export const gameData = {
  physics,
  styles: runningStyles.styles,
  personalities: personalities.personalities,
  controls,
  tracks: tracks.tracks,
  surfaces: surfaces.surfaces,
  jackets: jackets.jackets,
  names,
  coats,
  weather: weather.weather,
} as unknown as GameData;

export default gameData;
