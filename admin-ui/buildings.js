const names = {mill:'Watermill', oven:'Oven', workshop:'Carpenter’s workshop'};
const base = {
  mill:'Village mill · 3 batches in 69 min · 1.4 daily wear',
  oven:'Village oven · 3 batches per firing in 58 min · 1 daily wear',
  workshop:'Hall bench · 2 repair units in 84 min · up to 3 units spent per dawn',
};
const trades = [['','Any resident'],['mill','Miller'],['bake','Baker'],['mend','Carpenter'],['keep','Storekeeper'],
  ['harvest','Harvester'],['cut','Woodcutter'],['draw','Water carrier'],['weave','Weaver'],['report','Reporter']];
const measure = {proposed:'Motions raised',agreed:'Approved',rejected:'Rejected',postponed:'Postponed votes',completed:'Levels finished',
  wood:'Timber used on finished levels',flour:'Flour produced',bread:'Bread delivered',hungry:'Hungry adult mornings',missed:'Missed child breakfasts'};
export function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
export function group(cls,...items){
  const node=el('div',null,cls);
  node.append(...items);
  return node;
}
export function button(text,listener,cls){
  const b=el('button',text,cls);
  b.type='button';
  b.onclick=listener;
  return b;
}
function capacity(l){
  if(l.kind==='workshop')return l.output+' repair units per shift · up to '+l.limit*l.points+' condition points per dawn';
  return l.kind==='mill'?l.batches*3+' flour per full shift':l.batches*5+' loaves per full shift · '+l.fuel+' wood per firing';
}
export function table(headers,rows){
  const t=el('table');
  const head=t.createTHead().insertRow();
  for(const label of headers)head.append(el('th',label));
  const body=t.createTBody();
  for(const row of rows) {
    const tr=body.insertRow();
    for(const value of row)tr.insertCell().textContent=value;
  }
  return group('table-scroll',t);
}
function describeChange(before,after){
  const list=[];
  if(before.enabled!==after.enabled)list.push(after.enabled?'Open new upgrade proposals':'Close new upgrade proposals');
  const ids=new Set([...before.levels,...after.levels].map(l=>l.id));
  for(const id of ids){
    const old=before.levels.find(l=>l.id===id), next=after.levels.find(l=>l.id===id);
    if(!old || !next)list.push((next?'Add ':'Remove ')+(next??old).name+' · '+id);
    else for(const key of Object.keys(next)) if(next[key]!==old[key])
      list.push(next.name+' · '+key+' · '+(old[key]??'—')+' → '+next[key]);
  }
  return list;
}

export function buildingPanel(api,signOut){
  const get=id=>document.getElementById('building-'+id);
  const editor=get('editor'), review=get('review'), version=get('version'), status=get('status');
  let data, draft, selected, generation=0, loading=false;
  function reset(message=''){
    generation++;
    review.hidden=true;
    review.replaceChildren();
    status.textContent=message;
    status.className='';
    return generation;
  }
  function clear(){
    reset();
    loading=false;
    editor.inert=false;
    editor.replaceChildren();
    version.textContent='';
    data=draft=selected=null;
  }
  function fail(error){
    if(error.status===401)return signOut();
    reset(error.message);
    status.className='failed';
    status.focus();
  }
  async function open(message=''){
    if(data || loading)return;
    const request=reset('Loading buildings…');
    loading=true;
    try {
      const response=await api('buildings');
      if(request!==generation)return;
      loading=false;
      data=response;
      use(data.config,message);
    }catch(e){
      if(request!==generation)return;
      loading=false;
      fail(e);
      editor.replaceChildren(button('Retry',()=>open()));
    }
  }
  function use(plan,message){
    reset(message);
    draft=structuredClone(plan);
    selected=draft.levels.find(l=>l.kind==='mill')??draft.levels[0];
    render();
  }
  function loadPlan(plan,message){
    if(describeChange(data.config,draft).length && !window.confirm('Replace the changes currently in the editor?'))return;
    use(plan,message);
  }
  function field(obj,key,label,options={}){
    const wrap=el('label',label);
    const input=el(options.choices?'select':'input');
    if(options.choices) {
      for(const [id,name] of options.choices)input.add(new Option(name,id));
      if(!options.choices.some(([id])=>id===obj[key]))input.add(new Option('Missing · '+obj[key],obj[key]));
      input.value=obj[key];
    } else if(typeof obj[key]==='boolean'){
      input.type='checkbox';
      input.checked=obj[key];
      wrap.className='building-toggle';
    } else if(typeof obj[key]==='number'){
      input.type='number';
      input.min=options.min??0;
      input.max=options.max;
      input.required=true;
      input.value=obj[key];
    } else {
      input.required=true;
      input.maxLength=55;
      input.value=obj[key];
    }
    input.oninput=()=>{
      obj[key]=input.type==='checkbox'?input.checked:input.type==='number'?input.valueAsNumber:input.value;
      reset('Draft changed. Test before publishing.');
      options.change?.();
      if (key==='name' || key==='after' || key==='enabled') {
        const active=editor.querySelector('.building-list [aria-pressed=true]');
        if (active && obj===selected) updateLabel(active,obj);
      }
    };
    wrap.append(input);
    return wrap;
  }
  function add(kind,parent){
    const source=parent??data.defaults.levels.find(l=>l.kind===kind);
    let i=1;
    while(draft.levels.some(l=>l.id===kind+'-'+i))i++;
    selected={...source,id:kind+'-'+i,name:names[kind]+' '+(i+1),after:parent?.id??'',requires:''};
    draft.levels.push(selected);
    reset('New level added to the draft.');
    render();
  }
  function updateLabel(b,level){
    const parent=draft.levels.find(t=>t.id===level.after);
    b.replaceChildren(level.name||level.id,el('small',(parent?'From '+parent.name:'First level')+(level.enabled?'':' · Closed')));
  }
  function editLevel(l){
    const panel=group('building-settings');
    const summary=el('p',capacity(l),'building-yield');
    const update=()=>{summary.textContent=capacity(l);};
    const num=(k,label,max,min=0)=>field(l,k,label,{min,max,change:update});
    const choose=(k,label,choices)=>field(l,k,label,{choices});
    const section=(title,...fields)=>{
      const block=el('fieldset');
      block.append(el('legend',title),group('catalog-fields',...fields));
      panel.append(block);
    };
    const peers=draft.levels.filter(x=>x!==l);
    const option=x=>[x.id,x.name+' · '+x.id];
    panel.append(group('building-line',el('h3',names[l.kind]+' · '+l.id),field(l,'enabled','Offer level')),summary);
    section('Progression',field(l,'name','Level name'),
      choose('after','Previous level at this site',[['',l.kind==='workshop'?'Construct workshop':'Original building'],...peers.filter(x=>x.kind===l.kind).map(option)]),
      choose('requires','Also completed in village',[['','No additional project'],...peers.map(option)]),
      choose('appearance','Roof finish',[['timber','Timber'],['slate','Slate'],['tile','Clay tile']]));
    section('Who can propose it',choose('trade','Trade',trades),
      choose('skill','Earned skill milestone',[['','No milestone'],...data.skills.map(x=>[x.id,x.name])]),
      num('minAdults','Minimum adults',100,1),num('condition','Site condition at or below (%)',100),
      num('score','Local decision weight',90,1));
    panel.append(el('p','Condition applies to existing buildings. A higher weight makes this a stronger option in local simulations. The moot still votes.','chart-note'));
    section('Construction',num('wood','Timber bundles',120),num('shifts','Labour shifts',240,1),num('crew','Crew limit',12,1));
    const work=[num('minutes','Minutes per shift',180,10),num('wear','Daily wear in tenths',50),
      num('storage','Extra '+({oven:'bread',mill:'flour',workshop:'repair'})[l.kind]+' storage',500)];
    if(l.kind==='workshop')work.push(num('output','Repair units per shift',14,1),num('limit','Units usable per dawn',30,1),num('points','Condition per unit',16,1));
    else work.push(num('batches','Batches per shift',12,1));
    if(l.kind==='oven')work.push(num('fuel','Wood per firing',8,1));
    section('Finished building',...work);
    panel.append(el('p','Each level replaces the previous settings. Storage is the total addition above the original capacity. Wear of 8 means 0.8 condition lost daily.','chart-note'));
    const more=button('Add next level',()=>add(l.kind,l));
    more.disabled=draft.levels.length>=32;
    const remove=button('Remove level',()=>{
      draft.levels.splice(draft.levels.indexOf(l),1);
      selected=draft.levels.find(x=>x.kind===l.kind)??draft.levels[0];
      reset('Level removed from the draft.');
      render();
    });
    remove.disabled=peers.some(x=>x.after===l.id || x.requires===l.id);
    panel.append(group('building-line',more,remove));
    return panel;
  }

  function render(){
    version.textContent='Published revision '+data.revision+' · '+(data.config.enabled?'Open':'Closed');
    const sites=el('details',null,'card');
    sites.append(el('summary','Village buildings · '+data.sites.length),
      table(['Site','Condition','Current level','Proposed by','Activity'],data.sites.map(s=>[
        s.name+(s.id?' · '+s.id:''),s.condition==null?'—':s.condition+'%',s.installed?s.installed.name+' · '+capacity(s.installed):'Original',s.by??'—',s.activity||s.at||'—'])));
    const reload=button('Reload village',()=>{
      if(describeChange(data.config,draft).length && !window.confirm('Reload and replace unsaved changes?'))return;
      clear();void open();
    });
    const tools=group('building-line',reload,button('Published plan',()=>loadPlan(data.config,'Published settings loaded.')),
      button('Sample plan',()=>loadPlan(data.defaults,'Sample settings loaded. Turn on proposals to try them.')));
    if(data.saved)tools.append(button('Load saved draft · v'+data.saved.version,()=>loadPlan(data.saved.config,
      data.saved.revision===data.revision?'Saved draft loaded.':'This draft predates the current plan. Review every change.')));
    const list=group('building-list');
    for(const [kind,title] of Object.entries(names)){
      list.append(el('h3',title),el('p',base[kind],'chart-note'));
      const levels=draft.levels.filter(l=>l.kind===kind);
      for(const level of levels){
        const b=button(level.name,()=>{selected=level;render();editor.querySelector('[aria-pressed="true"]')?.focus();});
        b.setAttribute('aria-pressed',String(level===selected));
        updateLabel(b,level);
        list.append(b);
      }
      const branch=button('+ Add branch',()=>add(kind,null));
      branch.disabled=draft.levels.length>=32;
      list.append(branch);
    }
    const form=el('form',null,'card');
    const actions=group('building-line',button('Save draft',()=>{if(form.reportValidity())void submit('save');}),
      button('Test five days',()=>{if(form.reportValidity())void submit('preview');},'primary'));
    form.onsubmit=e=>e.preventDefault();
    form.append(group('building-line',field(draft,'enabled','Open upgrade proposals'),tools),
      group('building-layout',list,selected?editLevel(selected):el('p','Add a branch to get started.')),actions);
    const history=el('details',null,'card');
    history.append(el('summary','Publication history · '+data.history.length));
    for(const h of data.history)history.append(group('building-line',el('p','Revision '+h.revision+' · '+h.at+' · '+h.operator+' · '+h.reason),
      button('Load previous settings',()=>loadPlan(h.before,'Review and test the previous settings before restoring.'))));
    editor.replaceChildren(sites,form,history);
  }

  async function submit(op,extra={}){
    const request=reset(({save:'Saving draft…',preview:'Testing two private copies of the village…',publish:'Publishing levels…'})[op]);
    editor.inert=true;
    try{
      const result=await api('buildings/'+op,{expected:data.revision,draft,version:data.saved?.version??0,...extra});
      if(request!==generation)return;
      editor.inert=false;
      if(op==='publish'){
        clear();
        return open('Published revision '+result.revision+' · '+result.at);
      }
      if(op==='save'){
        data.saved={revision:data.revision,config:structuredClone(draft),version:result.version};
        render();
        status.textContent='Saved draft v'+result.version+'.';
        return;
      }
      const {trial,hash}=result;
      const changes=describeChange(data.config,draft);
      const summary=el('ul');
      for(const text of changes)summary.append(el('li',text));
      const detail=el('details');
      detail.append(el('summary','Draft village events · '+trial.draft.activity.length));
      for(const e of trial.draft.activity)detail.append(el('p',e.at+' · '+e.id+' · '+e.status));
      review.append(el('h3','Five-day comparison'),el('p','Local decisions with mortality on and arrivals closed. These trials leave the village unchanged.','chart-note'),
        table(['Measure','Current','Draft'],Object.entries(measure).map(([k,label])=>[label,trial.current.counts[k],trial.draft.counts[k]])),detail,summary);
      if(changes.length){
        const form=el('form');
        const label=el('label','Reason for publication'),reason=el('input');
        reason.required=true;reason.maxLength=300;label.append(reason);
        const publish=el('button','Publish tested plan','primary');
        form.append(label,publish);
        reason.pattern='.*\\S.*';
        form.onsubmit=e=>{e.preventDefault();if(reason.value.trim())void submit('publish',{hash,reason:reason.value.trim()});};
        review.append(form);
      }
      review.hidden=false;
      status.textContent=changes.length?'Test complete. Review changes before publishing within 30 minutes.':'Test complete. No published settings would change.';
      status.focus();
    }catch(e){
      if(request!==generation)return;
      editor.inert=false;
      fail(e);
    }
  }
  return {open,clear};
}
