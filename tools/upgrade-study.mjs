// Launch matched isolated villages. Never overwrite earlier runs.
// node tools/upgrade-study.mjs .local/harvest-1313.json .local/upgrades 20 30 40 50
// node tools/upgrade-study.mjs .local/harvest-1313.json .local/fair-study --fair 20 30 40 50
// node tools/upgrade-study.mjs .local/harvest-1313.json .local/salt-study --salt 20 30 40 50
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, openSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const [input,folder,...sizes]=process.argv.slice(2);
const mode=['--fair','--salt'].includes(sizes[0])?sizes.shift().slice(2):'upgrades';
assert.ok(sizes.length && sizes.every(n=>/^(1[2-9]|[2-5][0-9]|60)$/.test(n)));
mkdirSync(folder,{recursive:true});
const script=fileURLToPath(new URL('./population-study.mjs',import.meta.url));
const runs=sizes.flatMap(n=>[['normal',0],['stress',0],['reverse',1]].map(([scenario,seed])=>({n,scenario,seed})));
await Promise.all(runs.map(async({n,scenario,seed})=>{
  const file=join(folder,`pop-${scenario}-${seed}-${n}.jsonl`);
  const fd=openSync(file,'wx');
  const child=spawn(process.execPath,[script,input,n,scenario,String(seed),'1096',mode],
    {stdio:['ignore',fd,'inherit'],windowsHide:true});
  closeSync(fd);
  const [code]=await once(child,'close');
  console.log(file,code);
  if(code!==0)process.exitCode=1;
}));
