import {coverage, type Cell, type Level, type Move} from './core.js';
import {rubbing} from './rubbing.js';

// A geometric question, independent of the solver. Some useful impressions
// temporarily cover a finished mark. A paper gap, however, can never recover.
export function inspectSpot(level: Level, stack: readonly Move[], before: readonly Cell[], index: number, remaining: number) {
  const goal = level.target.join('');
  const wanted = goal[index] as Cell;
  const trail = stack.flatMap(({id,turn}, layer) => {
    const plate = level.plates.find(p=>p.id===id)!;
    return coverage(plate.mask,turn).includes(index) ? [{plate,turn,layer}] : [];
  });
  const candidates = [];
  if (remaining > 0 && wanted !== '.' && wanted !== before[index]) {
    for (const plate of level.plates) {
      if (plate.ink !== wanted || stack.some(m=>m.id===plate.id)) continue;
      for (const turn of plate.turns) {
        const mask = coverage(plate.mask,turn);
        if (!mask.includes(index) || mask.some(i=>goal[i]==='.')) continue;
        const {changes,matched} = rubbing(level,before,{id:plate.id,turn});
        candidates.push({plate,turn,mask,matched,spoiled:changes.filter(c=>c==='spoiled').length});
      }
    }
  }
  return {wanted,trail,candidates};
}
