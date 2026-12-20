import {el,group,button,table} from './buildings.js';

const measure={proposals:'Stalls proposed',approved:'Moot approvals',visitors:'Visitors',makers:'Distinct makers',
  made:'Pieces finished',advanced:'Grade advances',kept:'Kept for local use',trades:'Completed trades',
  hungry:'Hungry adult mornings',missed:'Missed child breakfasts'};
const names={mill:'Miller',bake:'Baker',mend:'Carpenter',keep:'Storekeeper',harvest:'Harvester',cut:'Woodcutter',
  draw:'Water carrier',weave:'Weaver',report:'Reporter',none:'Trade only',trap:'Salmon net',storage:'Preserved food storage',
  grain:'Barley',cloth:'Linen',whittle:'Whittling',stitch:'Stitching',pipe:'Piping',sing:'Singing'};
const caption=id=>names[id]||id.charAt(0).toUpperCase()+id.slice(1);
const tally=counts=>Object.entries(counts??{}).map(([id,n])=>n+' '+id).join(' · ')||'—';
const line=(...items)=>group('fair-line',...items);
const note=text=>el('p',text,'chart-note');
function details(label,...items){
  const d=el('details',null,'card');
  d.append(el('summary',label),...items);
  return d;
}
function changes(a,b,path=''){
  if(a===b)return [];
  if(a&&b&&typeof a==='object'&&typeof b==='object'){
    return [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>
      changes(a[k],b[k],path+(Array.isArray(b)?' '+(Number(k)+1):' '+k.replace(/[A-Z]/g,c=>' '+c.toLowerCase()))));
  }
  const name=x=>x==null?'—':typeof x==='object'?JSON.stringify(x):String(x);
  return [path.trim()+' · '+name(a)+' → '+name(b)];
}

export function fairPanel(api,signOut){
  const get=id=>document.getElementById('fair-'+id);
  const editor=get('editor'),review=get('review'),status=get('status'),version=get('version');
  let data,draft,focus,generation=0,loading=false;
  function reset(text=''){
    review.hidden=true;
    review.replaceChildren();
    status.className='';
    status.textContent=text;
    return ++generation;
  }
  function clear(){
    reset();
    editor.inert=false;
    loading=false;
    editor.replaceChildren();
    data=draft=focus=null;
    version.textContent='';
  }
  function fail(e){
    if(e.status===401)return signOut();
    reset(e.message);
    status.className='failed';
    status.focus();
  }
  async function open(message=''){
    if(data||loading)return;
    loading=true;
    const request=reset('Loading the fair…');
    try{
      const response=await api('fair');
      if(request!==generation)return;
      loading=false;
      data=response;
      load(data.config,message);
    }catch(e){
      if(request!==generation)return;
      loading=false;
      fail(e);
      editor.replaceChildren(button('Retry',()=>open()));
    }
  }
  function replace(){
    return !draft||!changes(data.config,draft).length||window.confirm('Replace the current edits?');
  }
  function load(plan,text){
    if(!replace())return;
    draft=structuredClone(plan);
    focus=draft;
    reset(text);
    render();
  }
  function edit(item=focus){
    focus=item;
    reset('Draft changed. Test the fair before publishing.');
    render();
  }
  function field(obj,key,label,options){
    const check=typeof obj[key]==='boolean',choices=options&&typeof options[0]!=='number'?options:null;
    const wrap=el('label',null,check?'fair-toggle':''),input=el(choices?'select':'input');
    if(choices){
      for(const entry of choices){
        const [id,title]=Array.isArray(entry)?entry:[entry,caption(entry)];
        input.add(new Option(title,id));
      }
      input.value=obj[key];
      if(input.selectedIndex<0){input.add(new Option('Missing · '+obj[key],obj[key]));input.value=obj[key];}
    }else if(check){
      input.type='checkbox';
      input.checked=obj[key];
    }else{
      input.type=options?'number':'text';
      if(options)[input.min,input.max]=options;
      else input.maxLength=48;
      input.required=true;
      input.value=obj[key];
    }
    input.oninput=()=>{
      obj[key]=check?input.checked:input.type==='number'?input.valueAsNumber:input.value;
      reset('Draft changed. Test the fair before publishing.');
      if(key==='effect'){
        obj.limit=obj.effect==='none'?0:1;
        obj.benefit=obj.effect==='none'?0:obj.effect==='trap'?2:6;
        render();
      }
      if(['name','enabled'].includes(key)&&obj===focus){
        const active=editor.querySelector('.building-list [aria-pressed=true]');
        active.textContent=title(obj);
      }
    };
    if(check)wrap.append(input,label);
    else wrap.append(label,input);
    return wrap;
  }
  const title=x=>x===draft?'Fair rules':(x.name||x.id||'Visitor')+(x.enabled?'':' · Closed');
  function select(item){
    focus=item;
    render();
    editor.querySelector('.building-list [aria-pressed=true]')?.focus();
  }
  function settings(){
    const panel=group('building-settings');
    const obj=focus,options=data.options;
    const num=(k,label,hi,lo=0)=>field(obj,k,label,[lo,hi]);
    const block=(name,...inputs)=>{
      const fs=el('fieldset');
      fs.append(el('legend',name),group('catalog-fields',...inputs));
      panel.append(fs);
    };
    if(obj===draft){
      block('Festival preparations',num('prepareDays','Days before the festival',14,1),
        num('startHour','Start hour (24h)',19,6),num('endHour','Finish hour (24h)',21,7),
        num('minFood','Bread and preserves per adult to start work',10),num('willowMinutes','Minutes to cut willow',90,5));
      block('Communal stall',field(obj,'requireVote','Require annual moot approval'),
        num('proposalScore','Proposal weight',90,1),num('tradeMinutes','Minutes per trade',90,5),num('tradeScore','Trade weight',90,1),
        num('keepMinutes','Minutes to put goods to use',90,5),num('keepScore','Local use weight',90,1));
      panel.append(note('The stall trades finished crafts on the green from 2 to 8 pm during the Salmon Festival. Weights influence local decisions. Residents can decline.'));
      block('Reputation',num('reputationGain','Gain after a trading year',25),
        num('reputationLoss','Loss after no sales',25),num('reputationCap','Maximum attendance bonus',50));
      panel.append(note('Reputation adds percentage points to attendance chances above zero. Each visitor rolls once per year.'));
    }else if(draft.crafts.includes(obj)){
      panel.append(line(el('h3','Craft · '+obj.id),field(obj,'enabled','Allow new work')));
      block('Materials and labour',field(obj,'name','Craft name'),field(obj,'input','Material',options.inputs),
        num('cost','Units per piece',20,1),num('reserve','Units left in store',200),num('minutes','Minutes per piece',180,5),
        num('capacity','Stock and annual production limit',40,1),num('perMaker','Pieces per maker per year',20,1));
      panel.append(note('Each piece uses village materials. Unsold goods carry over. Closing new work leaves existing pieces available to trade.'));
      block('Who takes an interest',field(obj,'trade','Preferred trade',[['','No preference'],...options.trades.filter(Boolean)]),
        field(obj,'interest','Preferred pastime',[['','No preference'],'whittle','stitch','pipe','sing']),
        field(obj,'skill','Required milestone',[['','No requirement'],...data.skills.map(s=>[s.id,s.name])]),
        num('score','Craft weight',90,1));
      block('Local use',field(obj,'effect','Benefit',options.effects),...(obj.effect==='none'?[]:[
        num('benefit',obj.effect==='trap'?'Extra portions per successful haul (even)':'Extra shelf space per cask',30,1),
        num('limit',obj.effect==='trap'?'Traps per run':'Total casks in use',12,1)]));
      panel.append(note('Grades follow each maker across festivals. Start at one piece. The bonus adds units of the visitor’s cargo to the base price.'));
      obj.tiers.forEach((t,i)=>{
        block('Grade '+(i+1),field(t,'name','Name'),field(t,'after','Pieces completed',[1,1000]),field(t,'bonus','Price bonus',[0,50]));
        if(i)panel.append(button('Remove grade '+(i+1),()=>{obj.tiers.splice(i,1);edit();}));
      });
      const more=button('Add grade',()=>{obj.tiers.push({name:'New grade',after:obj.tiers.at(-1).after+1,bonus:0});edit();});
      more.disabled=obj.tiers.length>=8;
      const remove=button('Remove craft',()=>{draft.crafts.splice(draft.crafts.indexOf(obj),1);edit(draft);});
      remove.disabled=draft.crafts.length===1||draft.visitors.some(v=>v.offers.some(o=>o.craft===obj.id))||
        data.stock.some(x=>x.id===obj.id)||data.pending.includes(obj.id);
      panel.append(line(more,remove),note('To remove a craft, wait until preparation ends, clear its stock and remove its offers.'));
    }else{
      panel.append(line(el('h3','Visitor'),field(obj,'enabled','May attend')));
      block('Journey and cargo',field(obj,'name','Visitor name and origin'),num('chance','Attendance chance (%)',100),
        field(obj,'item','Brings to the green',options.imports),num('stock','Total cargo per visit',500,1));
      panel.append(note('Each offer buys one piece. Demand and cargo both fall after a sale. The village needs room for the whole payment.'));
      obj.offers.forEach((o,i)=>{
        block('Offer '+(i+1),field(o,'craft','Buys',draft.crafts.map(c=>[c.id,c.name+' · '+c.id])),
          field(o,'price','Base payment',[1,100]),field(o,'demand','Maximum purchases',[1,40]),field(o,'quality','Minimum grade',[1,8]));
        if(obj.offers.length>1)panel.append(button('Remove offer '+(i+1),()=>{obj.offers.splice(i,1);edit();}));
      });
      const next=draft.crafts.find(c=>!obj.offers.some(o=>o.craft===c.id));
      const add=button('Add offer',()=>{
        const c=draft.crafts.find(c=>!obj.offers.some(o=>o.craft===c.id));
        if(c){obj.offers.push({craft:c.id,price:3,demand:1,quality:1});edit();}
      });
      add.disabled=!next;
      panel.append(line(add,button('Remove visitor',()=>{draft.visitors.splice(draft.visitors.indexOf(obj),1);edit(draft);})));
    }
    return panel;
  }

  function records(){
    const stats=data.historyOfFairs.slice().reverse();
    const s=data.season;
    if(s&&!s.closed)stats.unshift({...s,year:data.year,visitors:s.visitors.length});
    const ledger=details('Village records · '+data.stock.length+' unsold pieces · Reputation +'+data.reputation,
      note('Casks in storage · '+data.casks),
      note('Room for payments now · '+tally(data.room)),
      table(['Year','Stall','Visitors','Made','In use','Sold','Received'],stats.map(r=>[
        r.year,r.approved?'Approved':'Unapproved',r.visitors,tally(r.made),tally(r.kept),tally(r.sales),tally(r.imports)])),
      el('h3','Makers'),table(['Resident','Craft','Grade','Completed'],data.makers.map(m=>[m.maker,m.name,m.grade,m.count])),
      el('h3','On hand'),table(['Piece','Grade','Maker'],data.stock.map(o=>[o.name,o.grade,o.by])));
    if(s&&!s.closed)ledger.append(note('Festival '+data.year+' uses revision '+s.revision+'.'),
      table(['Visitor','Remaining cargo','Remaining demand'],s.visitors.map(v=>[v.name,v.stock+' '+v.item,v.offers.map(o=>o.demand+' '+o.craft).join(' · ')])));
    return ledger;
  }
  function render(){
    version.textContent='Published revision '+data.revision+' · '+(data.config.enabled?'Open':'Closed');
    const tools=line(button('Reload village',()=>{if(replace()){clear();void open();}}),
      button('Published plan',()=>load(data.config,'Published plan loaded.')),
      button('Sample plan',()=>load(data.defaults,'Sample loaded. Open the fair to try it.')));
    if(data.saved)tools.append(button('Load saved draft · v'+data.saved.version,()=>load(data.saved.config,
      data.saved.revision===data.revision?'Saved draft loaded.':'The published plan changed since this draft was saved.')));
    const list=group('building-list');
    const choice=x=>{
      const b=button(title(x),()=>select(x));
      b.setAttribute('aria-pressed',String(focus===x));
      list.append(b);
    };
    choice(draft);
    for(const [name,items] of [['Craft',draft.crafts],['Visitor',draft.visitors]]){
      list.append(el('h3',name+'s'));
      items.forEach(choice);
      const b=button('Add '+name.toLowerCase(),()=>{
        let i=1;
        while(draft.crafts.some(c=>c.id==='craft-'+i)||data.makers.some(m=>m.id==='craft-'+i))i++;
        const x=name==='Craft'?{...structuredClone(data.defaults.crafts[0]),name:'New craft '+i,id:'craft-'+i}:
          {enabled:true,name:'Visitor '+(items.length+1),item:'grain',stock:24,chance:70,
            offers:[{craft:draft.crafts[0].id,price:4,demand:2,quality:1}]};
        items.push(x);
        edit(x);
      });
      b.disabled=items.length>=12;
      list.append(b);
    }
    const form=el('form',null,'card building-settings');
    form.onsubmit=e=>e.preventDefault();
    form.append(line(field(draft,'enabled','Open the Salmon Fair'),tools),group('building-layout',list,settings()),
      line(button('Save draft',()=>{if(form.reportValidity())void submit('save');}),
        button('Test fair',()=>{if(form.reportValidity())void submit('preview');},'primary')));
    const history=details('Publication history · '+data.history.length);
    for(const h of data.history)history.append(line(el('p','Revision '+h.revision+' · '+h.at+' · '+h.operator+' · '+h.reason),
      button('Load previous settings',()=>load(h.before,'Review and test before restoring.'))));
    editor.replaceChildren(records(),form,history);
    if(!data.festivalEnabled)editor.prepend(note('The village festival is disabled. Rehearsals enable it in private copies only.'));
  }
  function result({trial,hash}){
    const diff=changes(data.config,draft),{current,draft:next}=trial;
    const log=group('fair-log');
    for(const e of next.log)log.append(el('p',e.at+' · '+e.text,'fair-record'));
    const summary=group('fair-log');
    for(const x of diff)summary.append(el('p',x,'fair-record'));
    review.append(el('h3','Festival rehearsal'),note('Two private copies start with today’s stores and weather. Each holds a festival in two weeks, with local decisions, mortality on and arrivals closed.'),
      table(['Measure','Published','Draft'],[...Object.entries(measure).map(([k,label])=>[label,current.counts[k],next.counts[k]]),
        ['Sold',tally(current.sales),tally(next.sales)],['Received',tally(current.imports),tally(next.imports)]]),
      details('Draft events · '+next.log.length,log),details('Settings changed · '+diff.length,summary));
    if(diff.length){
      const form=el('form'),label=el('label','Reason for publication'),input=el('input');
      input.required=true;
      input.maxLength=300;
      input.pattern='.*\\S.*';
      label.append(input);
      form.append(label,el('button','Publish tested plan','primary'));
      form.onsubmit=e=>{e.preventDefault();if(input.value.trim())void submit('publish',{hash,reason:input.value.trim()});};
      review.append(form);
    }
    review.hidden=false;
    status.textContent=diff.length?'Rehearsal complete. Review and publish within 30 minutes.':'Rehearsal complete. The settings are unchanged.';
    status.focus();
  }
  async function submit(op,extra={}){
    const request=reset(({save:'Saving draft…',preview:'Rehearsing two festivals in private copies…',publish:'Publishing tested settings…'})[op]);
    editor.inert=true;
    try{
      const response=await api('fair/'+op,{expected:data.revision,version:data.saved?.version??0,draft,...extra});
      if(request!==generation)return;
      editor.inert=false;
      if(op==='publish'){
        clear();
        return open('Published revision '+response.revision+' · '+response.at);
      }
      if(op==='save'){
        data.saved={version:response.version,revision:data.revision,config:structuredClone(draft)};
        render();
        status.textContent='Saved draft v'+response.version+'.';
      }else result(response);
    }catch(e){
      if(request!==generation)return;
      editor.inert=false;
      fail(e);
    }
  }
  return {open,clear};
}
