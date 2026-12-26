import fs from 'node:fs'; import vm from 'node:vm';
import {buildTopics, Bank} from '../engine.js';
const root = new URL('../../', import.meta.url), w = {};
vm.runInNewContext(fs.readFileSync(new URL('outline.js', root), 'utf8'), {window: w});
export const outline = w.OUTLINE, topics = buildTopics(w.OUTLINE);
export const packs = fs.readdirSync(new URL('toll/packs/', root)).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(new URL('toll/packs/' + f, root))));
export const bank = () => new Bank(topics, packs);
export const read = p => fs.readFileSync(new URL(p, root), 'utf8');
export const seeded = (a = 1) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
