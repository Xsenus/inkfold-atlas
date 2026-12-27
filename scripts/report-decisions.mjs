import {levels} from '../.test-build/levels.js';
import {profile,comparisons} from './decision-profile.mjs';
import {projectedComparisons} from './decisive-profile.mjs';
const from=Number(process.argv[2]??97);
if(!Number.isInteger(from)||from<1)throw Error('Expected a first campaign number');
const rows=levels.map(l=>profile(l,40_000,{sequences:true}));
const slice=rows.filter(p=>Number(p.id.slice(3))>=from);
console.log(JSON.stringify({
  scope:'Editorial diagnostics, not a release gate. Graphs apply to minimum-length paths only.',
  from, verifiedProfiles:rows.filter(r=>r.status==='complete').length,
  profilesOutsideBudget:rows.filter(r=>r.status==='budget').map(r=>r.id),
  warnings:comparisons(rows,from),
  projectedWarnings:projectedComparisons(levels,rows,from),
  plans:slice.map(r=>{const {key,...row}=r;return {...row,plans:row.plans?.map(({sequences,...plan})=>plan)};})
},null,2));
