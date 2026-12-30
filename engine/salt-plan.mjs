// The operator form and the simulation use the same defaults and bounds.
// Each entry is [label, initial value, minimum, maximum]. Switches omit the range.
export const saltSettings = {
  'Discovery': {
    enabled:['Open salt exploration and production',false],
    foragers:['Foragers can notice brine at the lower fell',true],
    scout:['Allow scouting and brine checks during Exploration',true],
    springChance:['Chance of finding brine per search (%)',12,0,100],
    scoutScore:['Scouting weight',38,1,90],
    scoutMinutes:['Minutes searching for springs',35,5,180],
    prospect:['Allow prospecting above the spring',true],
    prospectAfter:['Boiled measures before prospecting',4,0,500],
    seamChance:['Chance of finding rock salt per search (%)',22,0,100],
    prospectScore:['Prospecting weight',46,1,90],
    prospectMinutes:['Minutes testing the rock',48,5,180],
    searches:['Searches per resident per day',1,1,8],
    deposit:['Rock salt in a new seam (measures)',900,1,100000],
  },
  'Work and supplies': {
    start:['Earliest start (hour)',7,5,18],end:['Return by (hour)',19,9,22],
    minFood:['Half-days of ready food before new work (0 disables)',1,0,10],
    woodFloor:['Firewood to leave untouched',10,0,200],
    capacity:['Salt storage (measures)',80,1,10000],
    target:['Stop gathering at this stock',48,1,10000],
    crew:['Maximum simultaneous salt outings',2,1,12],
    shifts:['Production shifts per day across both sites',2,1,30],
    cureCost:['Salt per improved fish cure',1,1,20],
    cureBonus:['Extra portions recovered per cure (0 disables)',1,0,3],
    reserve:['Salt held back from curing',0,0,10000],
  },
  'Boiling house': {
    boil:['Allow brine boiling',true],houseScore:['Proposal weight',55,1,90],
    houseWood:['Timber to build',7,0,100],houseShifts:['Building shifts',10,1,180],
    boilScore:['Boiling weight',42,1,90],boilMinutes:['Boiling minutes',65,5,240],
    fuel:['Firewood per attempt',1,1,12],boilYield:['Measures per successful boil',2,1,30],
    boilChance:['Boiling success (%)',85,0,100],
  },
  'Timber-supported mine': {
    mine:['Allow mining',true],mineScore:['Proposal weight',57,1,90],
    mineWood:['Timber for supports',14,1,120],mineShifts:['Building shifts',20,1,240],
    digScore:['Mining weight',48,1,90],digMinutes:['Mining minutes',80,5,240],
    digYield:['Measures per successful dig',4,1,40],digChance:['Mining success (%)',80,0,100],
    maintenance:['Dig attempts per replacement support (0 disables)',8,0,100],
    upkeep:['Timber per replacement support',1,1,20],
  },
  'Tools and haulage': {
    tools:['Allow a tool and cart upgrade',true],toolsScore:['Proposal weight',51,1,90],
    toolsAfter:['Measures extracted before upgrading',12,0,10000],
    toolsWood:['Timber to fit out the mine',9,1,120],toolsShifts:['Upgrade shifts',12,1,200],
    extra:['Extra measures per successful dig',2,1,40],
    builders:['Builders per project',3,1,12],buildMinutes:['Minutes per building shift',70,10,180],
  },
  'Natural footpaths': {
    trails:['Wear paths on the fell',true],
    crossings:['Crossings to establish a fell path',32,2,500],
    regrowth:['Crossings lost each dawn on unfinished paths',1,0,20],
    climb:['Extra fatigue per unit climbed on the fell (%)',25,0,100],
    townCrossings:['Crossings to establish a village shortcut',12,2,500],
    townRegrowth:['Village shortcut wear lost each dawn',1,0,20],
  }
};

const fields=Object.assign({},...Object.values(saltSettings));
export const defaultSaltPlan=()=>Object.fromEntries(Object.entries(fields).map(([k,[,value]])=>[k,value]));
export function validateSaltPlan(p,w={}){
  const check=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{status:400});};
  check(p && typeof p==='object' && !Array.isArray(p) && Object.keys(p).length===Object.keys(fields).length,'Check the salt settings.');
  for(const [key,[label,value,min,max]] of Object.entries(fields)){
    check(Object.hasOwn(p,key) && (typeof value==='boolean' ? typeof p[key]==='boolean' :
      Number.isSafeInteger(p[key]) && p[key]>=min && p[key]<=max),'Check '+label+'.');
  }
  check(p.start<p.end,'Return time must be after the earliest start.');
  check(p.target<=p.capacity && p.reserve<=p.capacity,'The target and reserve must fit in salt storage.');
  check(p.capacity>=(w.supplies?.salt??0)+(w.salt?.inTransit??0),'Leave room for stored salt and loads on the road.');
  check(p.prospectAfter<=p.target || !p.prospect || w.salt?.seam,'Set the prospecting milestone at or below the stock target.');
  return p;
}
