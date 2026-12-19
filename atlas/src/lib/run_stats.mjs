export function drop_observation(runs,name){
 runs=runs.filter(run=>run.loot_checked===true&&Array.isArray(run.drops));
 const n=runs.length;
 if(!n)return '无个人样本';
 const hits=runs.filter(run=>run.drops.some(drop=>drop.itemName===name&&drop.qty>0)).length;
 const p=hits/n,z=1.96,scale=1+z*z/n;
 const center=(p+z*z/(2*n))/scale;
 const radius=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/scale;
 const pct=value=>(100*value).toFixed(1)+'%';
 return hits+'/'+n+' · '+pct(p)+' · 95% 区间 '+pct(Math.max(0,center-radius))+'–'+pct(Math.min(1,center+radius));
}
export function settled_summary(runs){
 const settled=runs.filter(row=>row.basis==='settled'&&row.duration_minutes>0);
 if(!settled.length)return null;
 const sum=key=>settled.reduce((total,row)=>total+row[key],0);
 const gross=sum('gross_return_ex'),net=gross-sum('ticket_cost_ex');
 return {count:settled.length,net,hourly:60*net/sum('duration_minutes'),break_even:gross/settled.length};
}
export function run_amounts(ticket,duration,extra,receipt,loot){
 const values=[ticket,duration,extra,receipt,loot].map(Number);
 if(ticket.trim()===''||duration.trim()===''||values.some(value=>!Number.isFinite(value)||value<0)||values[1]<=0)throw Error('请填写非负金额和大于零的耗时');
 const settled=receipt.trim()!=='';
 return {ticket:values[0],minutes:values[1],gross:settled?values[3]:values[2]+values[4],basis:settled?'settled':'estimate'};
}

export function map_summary(sessions,basis){
 const rows=sessions.filter(row=>row.basis===basis&&Number.isSafeInteger(row.maps_run)&&row.maps_run>0&&
  row.duration_minutes>0&&[row.duration_minutes,row.investment_ex,row.gross_return_ex].every(value=>Number.isFinite(value)&&value>=0))
 const total=key=>rows.reduce((sum,row)=>sum+row[key],0)
 const maps=total('maps_run'),minutes=total('duration_minutes'),cost=total('investment_ex')
 const net=total('gross_return_ex')-cost
 return {rows,maps,net,hourly:minutes?60*net/minutes:null,per_map:maps?net/maps:null,roi:cost?100*net/cost:null}
}

export function runs_for_ninety(probability){
 if(!(probability>0))return null
 if(probability>=0.9)return 1
 return Math.ceil(Math.log(0.1)/Math.log1p(-probability))
}

// Compare settled runs only. Leave out each route's fastest earning round as a stress test.
export function route_comparison(sessions,league,now=Date.now()){
 const grouped=new Map()
 for(const row of map_summary(sessions,'settled').rows){
  const age=now-Date.parse(row.recorded_at??row.created_at)
  if(row.league!==league||!row.strategy||!Number.isFinite(age)||age<0||age>7*86400000)continue
  if(!grouped.has(row.strategy))grouped.set(row.strategy,[])
  grouped.get(row.strategy).push(row)
 }
 const hourly=row=>(row.gross_return_ex-row.investment_ex)*60/row.duration_minutes
 return Array.from(grouped,([strategy,rows])=>{
  rows.sort((a,b)=>hourly(b)-hourly(a))
  const total=map_summary(rows,'settled')
  const stress=map_summary(rows.slice(1),'settled')
  const sufficient=rows.length>=3&&total.maps>=20&&stress.maps>=10
  return {strategy,stress_receipts:stress.rows.reduce((sum,row)=>sum+row.gross_return_ex,0),
    stress_maps:stress.maps,stress_minutes:stress.rows.reduce((sum,row)=>sum+row.duration_minutes,0),receipt_per_map:rows.reduce((sum,row)=>sum+row.gross_return_ex,0)/total.maps,
    minutes_per_map:rows.reduce((sum,row)=>sum+row.duration_minutes,0)/total.maps,rounds:rows.length,maps:total.maps,hourly:total.hourly,stress:stress.hourly,
    losses:rows.filter(row=>hourly(row)<0).length,sufficient}
 }).sort((a,b)=>Number(b.sufficient)-Number(a.sufficient)||(b.stress??-Infinity)-(a.stress??-Infinity)||b.hourly-a.hourly)
}

const groups={Breach:'breach',Delirium:'delirium',Ritual:'ritual',Essences:'essence',Abyss:'abyss',Expedition:'expedition',Forgemarks:'forgemarks',Verisium:'verisium'}
// The Ritual price feed also contains Abyss rewards and expedition items.
// Use a narrow set of mapped Omens rather than assigning the entire feed to Ritual.
function strategy_for(row){
 if(row.market_group!=='Ritual')return groups[row.market_group]
 if(['Omen of Light','Omen of Abyssal Echoes'].includes(row.name))return 'abyss'
 if(['Omen of Whittling','Omen of Sinistral Erasure','Omen of Dextral Erasure'].includes(row.name))return 'ritual'
 return null
}
export function market_targets(items,league,now=Date.now()){
 const best=new Map()
 for(const row of items){
  const key=strategy_for(row),age=now-Date.parse(row.updated_at)
  if(!key||row.league!==league||row.price_source!=='poe.ninja'||row.unit!=='exalted'||!Number.isFinite(age)||age< -300000||age>7200000)continue
  if(![row.avg_price,row.volume_ex].every(value=>Number.isFinite(value)&&value>0))continue
  if(!best.has(key)||row.volume_ex>best.get(key).volume_ex)best.set(key,row)
 }
 return Array.from(best,([key,row])=>({key,...row})).sort((a,b)=>b.volume_ex-a.volume_ex)
}
