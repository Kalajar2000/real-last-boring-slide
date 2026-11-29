// Running order of the talk.
import court from './court.js';
import title from './title.js';
import lattice from './lattice.js';
import panel from './panel.js';
import wall from './wall.js';
import plant from './plant.js';
import flow from './flow.js';
import threshold from './threshold.js';
import corridor from './corridor.js';
import stop from './stop.js';
import fizzle from './fizzle.js';
import watch from './watch.js';
const ENTER = { court: 'fade', title: 'scan', lattice: 'push', panel: 'iris', wall: 'dots', plant: 'whip', flow: 'ripple', threshold: 'flash', corridor: 'push', stop: 'ember', fizzle: 'burn', watch: 'fade' };
export const SCENES = [court, title, lattice, panel, wall, plant, flow, threshold, corridor, stop, fizzle, watch].map(s => ({ ...s, enterWith: ENTER[s.id] || 'fade' }));
