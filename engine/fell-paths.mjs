import { addEdge, addNode, clearWalk, place, touch } from './roads.mjs';
import { dist, r2, segDist } from './geom.mjs';
import { heightAt } from './terrain.mjs';

export const FELL='fell-bilberries', SPRING='salt-spring', SEAM='salt-seam';

// Unmarked walks are routable, but do not appear as roads or open new building
// frontages. Each site has its own node so the returning walk follows the same ground.
function link(map,site,from){
  const to=site.node=addNode(map,...site.at);
  const rise=heightAt(map,...site.at)-heightAt(map,...map.nodes[from]);
  (map.fellWalks??=[]).push({from,to,site:site.id,rise});
}
export function prepareFell(map){
  if(map.fellWalks)return;
  const patch=place(map,FELL);
  if(!patch||!map.terrain.fell)return;
  const start=map.nodes[patch.node];
  if(dist(start,patch.at)>0.5 && clearWalk(map,start,patch.at))link(map,patch,patch.node);
  else if(dist(start,patch.at)<=0.5){map.fellWalks=[];touch(map);}
}

// Place the spring and the test face only once somebody finds evidence.
// Search clear ground towards the ridge without consuming village randomness.
export function revealSite(map,id){
  const prior=place(map,id);
  if(prior)return prior;
  const spring=id===SPRING, base=place(map,spring?FELL:SPRING);
  if(!base||!map.fellWalks)return;
  const summit=map.terrain.fell.crest.reduce((best,p)=>p[2]>best[2]?p:best);
  const heading=Math.atan2(summit[1]-base.y,summit[0]-base.x);
  let best;
  for(const range of spring?[6,5,7,4]:[11,9,8,7,6])for(let i=-10;i<=10;i++){
    const angle=heading+i*0.13;
    const x=r2(base.x+range*Math.cos(angle)),y=r2(base.y+range*Math.sin(angle)),at=[x,y];
    if(x<3||y<3||x>map.w-3||y>map.h-3||!clearWalk(map,base.at,at)||
      map.places.some(p=>dist(at,p.at)<3)||map.edges.some(([a,b])=>segDist(at,map.nodes[a],map.nodes[b]).d<2))continue;
    const trees=map.trees.filter(t=>dist(t,at)<range+2);
    if(trees.some(t=>dist(t,at)<1.2))continue;
    const score=heightAt(map,x,y)-Math.abs(i)*0.4-trees.filter(t=>segDist(t,base.at,at).d<0.45).length*4;
    if(!best||score>best.score)best={x,y,at,score};
  }
  if(!best)return;
  const {x,y,at}=best;
  const site={id,kind:'saltSite',name:spring?'Brine spring':'Rock outcrop',stage:2,x,y,at};
  map.places.push(site);
  link(map,site,base.node);
  return site;
}

export function fadeFell(w){
  if(!w.saltPlan?.enabled||!w.saltPlan.trails)return;
  const wear=w.salt?.wear??{};
  for(const key of Object.keys(wear))if((wear[key]-=w.saltPlan.regrowth)<=0)delete wear[key];
}

// Record completed legs, including several passed waypoints in one tick.
// Never award a crossing for selecting an action or stopping partway along it.
export function crossFell({world:w,map},walked,emit){
  const p=w.saltPlan;
  if(!p?.enabled||!map.fellWalks)return 0;
  let fatigue=0;
  for(const leg of map.fellWalks){
    const a=map.nodes[leg.from],b=map.nodes[leg.to];
    for(let i=1;i<walked.length;i++){
      const x=walked[i-1],y=walked[i];
      const uphill=dist(x,a)<0.05&&dist(y,b)<0.05;
      if(!uphill&&!(dist(x,b)<0.05&&dist(y,a)<0.05))continue;
      fatigue+=Math.max(0,uphill?leg.rise:-leg.rise)*p.climb/100;
      if(!p.trails||leg.path)break;
      const s=w.salt,key=leg.site;
      s.crossings[key]=(s.crossings[key]??0)+1;
      s.wear[key]=(s.wear[key]??0)+1;
      if(s.wear[key]<p.crossings)break;
      const count=s.wear[key];
      delete s.wear[key];
      leg.path=true;
      const road=map.roads.push({name:null,kind:'path'})-1;
      addEdge(map,leg.from,leg.to,'path',road);
      s.paths[key]=w.minute;
      emit('build','Repeated walks to '+place(map,key).name+' have worn a path through the grass.',[],
        {salt:{task:'path',site:key,count}},key);
      break;
    }
  }
  return fatigue;
}
