import { el, group, button, table } from './buildings.js';

const line=(...items)=>group('salt-line',...items);
const note=t=>el('p',t,'chart-note');
const measures={walks:'Exploration walks completed',walkChecks:'Brine checks on those walks',
  scout:'All searches for brine',spring:'New spring discoveries',prospect:'Tests of the rock',seam:'New seams found',
  proposed:'Works proposed',agreed:'Works approved',house:'Boiling houses built',mine:'Mines opened',tools:'Cart sheds built',
  path:'New paths on the fell',boil:'Salt from brine',dig:'Salt from the seam',empty:'Empty production shifts',
  delivery:'Measures delivered',lost:'Measures lost in transit',used:'Measures used for fish',stock:'Closing stock',
  hungry:'Hungry adult mornings',missed:'Missed child breakfasts'};
const guidance=[
  'Explorers spend 40 minutes at their destination. A walk on the Lower fell can reveal brine if scouting is open and the search takes at most 40 minutes. Foragers have a separate switch. All three share the daily search limit.',
  'Daylight, weather, travel and personal needs also limit outings. The improved cure uses local salt only when the extra portions fit. Ordinary curing remains available.',
  'Boiling uses fuel even when the brine is too weak. The voted bill remains fixed after publication.',
  'Only successful digs deplete the seam. Each replacement support uses timber, even on an empty shift.',
  'A miner can propose the upgrade after enough salt is extracted. Installed improvements persist.',
  'Each completed stretch counts in both directions. Grass grows back at dawn. Established paths stay on the map. Village shortcut settings also apply in town while the plan is open.'
];
function details(title,...body){
  const d=el('details',null,'card');
  d.append(el('summary',title),...body);
  return d;
}

export function saltPanel(api,signOut){
  const get=k=>document.getElementById('salt-'+k);
  const editor=get('editor'),review=get('review'),status=get('status'),version=get('version');
  let data,draft,generation=0,busy=false;
  function reset(text=''){
    review.hidden=true;
    review.replaceChildren();
    status.className='';
    status.textContent=text;
    return ++generation;
  }
  function clear(){
    reset();
    busy=editor.inert=false;
    editor.replaceChildren();
    version.textContent='';
    data=draft=null;
  }
  function canReplace(){
    return !data||Object.keys(data.config).every(k=>draft[k]===data.config[k])||confirm('Replace the current editor contents?');
  }
  function load(plan){
    if(!canReplace())return;
    draft=structuredClone(plan);
    reset('Plan loaded. Test it before publishing.');
    render();
  }
  function stats(){
    const s=data.salt??{},works=s.built??{};
    const rows=[['Brine spring',data.spring],['Searches for brine',data.springSearches],
      ['Rock seam',data.seam],['Salt in store',data.stock+' measures'],
      ['Still in the ground',s.remaining==null?'Unknown':s.remaining+' of '+s.deposit+' measures'],
      ['Boiled / mined',(s.boiled??0)+' / '+(s.mined??0)],['Used to cure fish',s.used??0],
      ['In transit / lost',(s.inTransit??0)+' / '+(s.lost??0)],['Empty production shifts',s.empty??0],
      ['Completed works',['house','mine','tools'].map((k,i)=>works[k]?['Boiling house','Mine','Picks and carts'][i]:null).filter(Boolean).join(' · ')||'None']];
    const d=details('Village records · '+data.stock+' salt in store · '+(works.mine?'Mine open':s.seam?'Seam found':'No mine'),
      table(['Milestone','Village record'],rows));
    const food=data.food;
    if(food?.readyDays!=null){
      d.append(el('h3','Food for salt work'),
        note(food.readyDays.toFixed(2)+' days ready · '+food.sharedDays.toFixed(2)+' shared · '+food.larderDays.toFixed(2)+' in larders'),
        note(food.minimum?(food.enough?'Reserve met':'Waiting for food')+' · '+food.minimum+(food.minimum===1?' day required':' days required'):'Reserve check off'));
    }
    for(const p of data.motions??[])d.append(note(p.title+' · '+p.stage+' · '+p.supporters+' in favour · '+p.opposed+' opposed · A hearing takes '+p.needed+' backers'));
    for(const p of data.projects)d.append(note(p.title+' · '+p.shifts+' / '+p.need+' shifts · '+p.used+' / '+p.wood+' wood'));
    if(data.trails.length)d.append(table(['Route to','Footpath'],data.trails.map(t=>[t.site,t.since?'Established '+t.since:
      t.wear+' / '+data.config.crossings+' crossings after regrowth'])));
    const x=data.exploration;
    if(x){
      d.append(el('h3','Exploration · past seven village days'),
        note('Current residents · '+x.eligible+' opportunities · '+x.shown+' shown · '+x.chosen+' chosen · '+x.walks+' completed · '+x.fell+' on the Lower fell'));
      if(x.people.length){
        const people=table(['Explorer','Days out','Last destination'],x.people.map(p=>[p.name,p.days,p.last]));
        people.classList.add('explorers');
        d.append(people);
      }
    }
    return d;
  }
  function inputFor(key,[label,value,min,max]){
    const check=typeof value==='boolean';
    const holder=el('label',null,check?'salt-toggle':''),input=el('input');
    input.name=key;
    input.type=check?'checkbox':'number';
    if(check)input.checked=draft[key];
    else Object.assign(input,{value:draft[key],min,max,step:1,required:true});
    input.oninput=()=>{
      draft[key]=check?input.checked:input.valueAsNumber;
      reset('Draft changed. Test the plan before publishing.');
    };
    holder.append(check?input:label,check?label:input);
    return holder;
  }
  function render(){
    version.textContent='Published revision '+data.revision+' · '+(data.config.enabled?'Open':'Closed');
    const tools=line(button('Reload village',()=>{if(canReplace()){clear();void open();}}),
      button('Published plan',()=>load(data.config)),button('Sample plan',()=>load({...data.defaults,enabled:true})));
    if(data.saved)tools.append(button('Load saved draft · v'+data.saved.version,()=>load(data.saved.config)));
    const form=el('form',null,'card building-settings');
    form.onsubmit=e=>e.preventDefault();
    const groups=Object.entries(data.settings);
    form.append(tools,inputFor('enabled',groups[0][1].enabled));
    if(!data.hasFell)form.append(note('No Lower fell foraging site is available on this map.'));
    for(const [i,[name,settings]] of groups.entries()){
      const fieldset=el('fieldset');
      const fields=Object.entries(settings).filter(([key])=>key!=='enabled');
      const controls=flag=>fields.filter(([,spec])=>(typeof spec[1]==='boolean')===flag).map(([key,spec])=>inputFor(key,spec));
      fieldset.append(el('legend',name),note(guidance[i]));
      if(settings.minFood)fieldset.append(note('Each unit covers half a day for the whole village. The check uses ready food in shared stores and larders, adjusted for children and cold. Zero turns the check off.'));
      fieldset.append(line(...controls(true)),group('catalog-fields',...controls(false)));
      form.append(fieldset);
    }
    form.append(line(button('Save draft',()=>{if(form.reportValidity())void submit('save');}),
      button('Test saltworks',()=>{if(form.reportValidity())void submit('preview');},'primary')));
    const history=details('Publication history · '+data.history.length);
    for(const h of data.history)history.append(line(note('Revision '+h.revision+' · '+h.at+' · '+h.operator+' · '+h.reason),
      button('Load previous settings',()=>load(h.before))));
    editor.replaceChildren(stats(),form,history);
  }
  function result({trial,hash}){
    const settings=Object.assign({},...Object.values(data.settings));
    const changed=Object.keys(draft).filter(k=>draft[k]!==data.config[k]);
    const log=el('ul');
    for(const entry of trial.draft.log)log.append(el('li',entry.at+' · '+entry.text));
    review.append(el('h3',data.days+' days on the fell'),
      note('Two copies start at the current date with mortality on, immigration closed and residents making local choices. Counts cover this trial only.'),
      table(['Measure','Published','Draft'],Object.entries(measures).map(([k,name])=>[name,trial.current.counts[k],trial.draft.counts[k]])),
      details('Draft discoveries, paths and decisions · '+trial.draft.log.length,log));
    if(changed.length){
      const form=el('form'),input=el('input'),label=el('label','Reason for publication');
      input.required=true;
      input.maxLength=300;
      label.append(input);
      form.append(label,el('button','Publish tested plan','primary'));
      form.onsubmit=e=>{e.preventDefault();if(input.value.trim())void submit('publish',{hash,reason:input.value.trim()});};
      review.append(table(['Setting','Published','Draft'],changed.map(k=>[settings[k][0],data.config[k],draft[k]])),form);
    }
    review.hidden=false;
    status.textContent=changed.length?'Trial complete. Review and publish within 30 minutes.':'Trial complete. No settings changed.';
    status.focus();
  }
  async function submit(op,extra={}){
    if(busy)return;
    const request=reset(({open:'Reading village records…',save:'Saving draft…',preview:'Running two private trials…',publish:'Publishing tested settings…'})[op]);
    busy=editor.inert=true;
    try{
      const response=op==='open'?await api('salt'):await api('salt/'+op,{expected:data.revision,version:data.saved?.version??0,draft,...extra});
      if(request!==generation)return;
      busy=editor.inert=false;
      if(op==='open'){
        data=response;
        draft=structuredClone(data.config);
        render();
        status.textContent=extra.message||'';
      }else if(op==='publish'){
        clear();
        return open('Published revision '+response.revision+' · '+response.at);
      }else if(op==='save'){
        data.saved={version:response.version,revision:data.revision,config:structuredClone(draft)};
        render();
        status.textContent='Saved draft v'+response.version+'.';
      }else result(response);
    }catch(e){
      if(request!==generation)return;
      busy=editor.inert=false;
      if(e.status===401)return signOut();
      reset(e.message);
      status.className='failed';
      status.focus();
    }
  }
  function open(message=''){if(!data)return submit('open',{message});}
  return {open,clear};
}
