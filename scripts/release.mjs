import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {catalog,levels} from '../.test-build/levels.js';
import {validate,replay,won} from '../.test-build/core.js';
import {solve,referencePaint} from '../.test-build/solver.js';
import {campaignSignatures} from './canonical.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
levels.forEach(validate);
const signatures=campaignSignatures(levels);
const ids=new Set(), manifest=levels.map((level,i)=>{
  if(ids.has(level.id))throw Error('Duplicate ID: '+level.id);ids.add(level.id);
  const key=signatures[i], chapter=catalog.chapters[catalog.orders[i].chapterIndex].definition;
  const result=solve(level);
  if(!result.solution||result.exhausted||!won(level,result.solution)||referencePaint(level,result.solution)!==replay(level,result.solution).join(''))throw Error('No verified replay: '+level.id);
  return {id:level.id,revision:level.revision,family:i<5?'intro-printmaking':chapter.id,seriesId:chapter.id,series:chapter.title,name:level.title,teachingObjective:level.note,signatureVersion:2,signature:digest(key),nodes:result.nodes,verifiedRecipe:result.solution};
});
const path=new URL('../docs/campaign-manifest.json',import.meta.url), json=JSON.stringify(manifest,null,2)+'\n';
if(process.argv.includes('--write'))writeFileSync(path,json);
else if(readFileSync(path,'utf8').replace(/\r\n/g,'\n')!==json)throw Error('manifest drift');
if(process.argv.includes('--release')&&manifest.length<1000){console.error('RELEASE BLOCKED: '+manifest.length+'/1000 verified levels');process.exitCode=1;}
else console.log(manifest.length+' verified levels; stage only, not a release certificate');
