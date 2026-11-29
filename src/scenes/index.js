// Running order of the talk, and the transition that brings each world in.
import probe from './probe.js';
const ENTER = { probe: 'fade' };   // id: fade | scan | push | iris | dots | whip | ripple | flash | ember | burn
export const SCENES = [probe].map(s => ({ ...s, enterWith: ENTER[s.id] || 'fade' }));
