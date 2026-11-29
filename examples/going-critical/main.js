import { boot } from './engine/engine.js';
import { SCENES } from './scenes/index.js';
import { TRANSITIONS } from './transitions.js';
boot({ scenes: SCENES, transitions: TRANSITIONS, title: 'Going Critical' });
