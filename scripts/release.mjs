import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {levels} from '../.test-build/levels.js';
import {validate,replay,won} from '../.test-build/core.js';
import {solve,referencePaint} from '../.test-build/solver.js';
const digest=s=>createHash('sha256').update(s).digest('hex');
import {canonical} from './canonical.mjs';
const ids=new Set(), seen=new Set(), manifest=levels.map(level=>{
  validate(level);
  if(ids.has(level.id))throw Error('Duplicate ID: '+level.id);ids.add(level.id);
  const key=canonical(level.target);if(seen.has(key))throw Error('Equivalent level: '+level.id);seen.add(key);
  const result=solve(level);
  if(!result.solution||result.exhausted||!won(level,result.solution)||referencePaint(level,result.solution)!==replay(level,result.solution).join(''))throw Error('No verified replay: '+level.id);
  return {id:level.id,revision:level.revision,family:'intro-printmaking',name:level.title,teachingObjective:level.note,signature:digest(key),nodes:result.nodes,verifiedRecipe:result.solution};
});
const path=new URL('../docs/campaign-manifest.json',import.meta.url), json=JSON.stringify(manifest,null,2)+'\n';
if(process.argv.includes('--write'))writeFileSync(path,json);
else if(readFileSync(path,'utf8').replace(/\r\n/g,'\n')!==json)throw Error('manifest drift');
if(process.argv.includes('--release')&&manifest.length<1000){console.error('RELEASE BLOCKED: '+manifest.length+'/1000 verified levels');process.exitCode=1;}
else console.log(manifest.length+' verified levels; stage only, not a release certificate');
