export function format_boss_price(value,rate){
 if(!Number.isFinite(value))return '待核价'
 if(Number.isFinite(rate)&&rate>0&&Math.abs(value)>=rate)return (value/rate).toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:2})+' div'
 return Number(value.toPrecision(4)).toLocaleString('en-US',{maximumSignificantDigits:4})+' EX'
}

// A sample must count one exclusive reward for each completed encounter.
// Never pool patches, infer attempts from items, or mix regular and Uber runs.
export function reviewed_sample(entry,league,evidence,now=Date.now()){
 const pool=entry.main_pool
 if(!pool?.length||league!=='Conquerors of Wraeclast'||!evidence?.track_at||evidence.missing?.includes('社区分表'))return null
 if([evidence.track_at,evidence.wiki_at].some(time=>!Number.isFinite(time)||time>now+300000||now-time>48*3600000))return null
 if(!pool.every(name=>evidence.names?.includes(name)))return null
 const valid=(evidence.tracked??[]).filter(row=>{
  if(!/^1\.0\.\d+[a-z]?$/.test(row.version)||!['regular','normal','repeatable'].includes(row.tier?.toLowerCase()))return false
  if(!Number.isSafeInteger(row.runs)||row.runs<300||row.total!==row.runs||row.counts?.length!==pool.length)return false
  const labels=row.counts.map(item=>String(item.label).toLowerCase())
  if(new Set(labels).size!==pool.length||!pool.every(name=>labels.includes(name.toLowerCase())))return false
  const hits=pool.map(name=>row.counts[labels.indexOf(name.toLowerCase())].hits)
  return hits.every(value=>Number.isSafeInteger(value)&&value>=0)&&hits.reduce((a,b)=>a+b,0)===row.runs
 })
 if(!valid.length)return null
 const newest=valid.map(row=>row.version).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0]
 const rows=valid.filter(row=>row.version===newest)
 if(new Set(rows.map(row=>row.tier.toLowerCase())).size!==1)return null
 const row=rows.sort((a,b)=>b.runs-a.runs)[0]
 if(rows.some(other=>other.runs===row.runs&&other.counts.some(item=>row.counts.find(peer=>peer.label.toLowerCase()===item.label.toLowerCase())?.hits!==item.hits)))return null
 return {...row,weights:pool.map(name=>row.counts.find(item=>item.label.toLowerCase()===name.toLowerCase()).hits)}
}

export function simulate_season({main,extra,cost,minutes,attempts,clear,sale,other,trials=3000}){
 if(![cost,minutes,attempts,clear,sale,other].every(v=>Number.isFinite(v)&&v>=0&&v<=1e10)||minutes<=0||clear>1||sale>1||!Number.isInteger(attempts)||attempts<1||attempts>200)return {error:'请检查成本、通关率、卖价、耗时和次数。'}
 const drops=main.concat(extra)
 if(drops.some(row=>!Number.isFinite(row.p)||row.p<0||row.p>1))return {error:'掉率需要在 0% 到 100% 之间。'}
 if(main.length&&Math.abs(main.reduce((sum,row)=>sum+row.p,0)-1)>1e-8)return {error:'主池每场只出一件，各项概率合计需为 100%。'}
 const missing=drops.find(row=>row.p>0&&(!Number.isFinite(row.price)||row.price<0||row.price>1e10))
 if(missing)return {error:missing.name+' 缺少报价，请填写单价或调整概率。'}
 const average=rows=>rows.reduce((sum,row)=>sum+(row.p?row.p*row.price:0),0)
 const gross_on_clear=other+sale*(average(main)+average(extra))
 const gross=clear*gross_on_clear,net=gross-cost
 let seed=76241
 function random(){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0
  return seed/4294967296
 }
 const samples=[]
 let losses=0
 const budget=attempts*cost
 for(let iteration=0;iteration<trials;iteration++){
  let proceeds=0
  for(let turn=0;turn<attempts;turn++){
   if(random()>=clear)continue
   proceeds+=other
   let pick=random()
   for(const row of main){
    pick-=row.p
    if(pick<0){proceeds+=sale*row.price;break}
   }
   for(const row of extra)if(random()<row.p)proceeds+=sale*row.price
  }
  const profit=proceeds-budget
  if(profit< -1e-8)losses++
  samples.push(profit)
 }
 samples.sort((a,b)=>a-b)
 const quantile=q=>samples[Math.floor(q*trials)]
 return {net,gross,budget,hourly:net*60/minutes,roi:cost?net/cost:null,loss:losses/trials,
  needed:cost===0?0:gross_on_clear?cost/gross_on_clear:Infinity,
  p10:quantile(.1),p50:quantile(.5),p90:quantile(.9),total:net*attempts}
}

// Bounds over all possible main-pool weights, conditional on one reward per clear.
export function ticket_bounds({main,extra,cost,clear,sale,other}){
 if(main.length<2||![cost,other,clear,sale].every(v=>Number.isFinite(v)&&v>=0&&v<=1e10)||clear>1||sale>1)return null
 if(extra.some(row=>!Number.isFinite(row.p)||row.p<0||row.p>1))return null
 const active=extra.filter(row=>row.p>0)
 const missing=main.concat(active).filter(row=>!Number.isFinite(row.price)||row.price<0||row.price>1e10)
 if(missing.length)return {missing:missing.map(row=>row.name)}
 const fixed=other+sale*active.reduce((sum,row)=>sum+row.p*row.price,0)
 const sorted=main.map(row=>({name:row.name,value:clear*(fixed+sale*row.price)})).sort((a,b)=>b.value-a.value)
 const [best,second]=sorted,low=sorted.at(-1).value
 const required=value=>cost<=value?0:cost>best.value?null:(cost-value)/(best.value-value)
 const winners=sorted.filter(item=>item.value>=cost)
 let profitable=null
 if(winners.length&&winners.length<sorted.length){
  const best_loss=sorted[winners.length].value
  const weakest_win=winners.at(-1).value
  profitable={names:winners.map(item=>item.name),min:(cost-best_loss)/(best.value-best_loss),max:(cost-low)/(weakest_win-low)}
 }
 return {low,high:best.value,name:best.name,min:required(second.value),max:required(low),profitable}
}

export function quote_summary(raw){
 const parts=raw.trim().split(/[\s,，;；]+/)
 if(!raw.trim()||parts.length>100||parts.some(part=>!/^(?:\d+\.?\d*|\.\d+)$/.test(part)||!(Number(part)>0&&Number(part)<=1e10)))return null
 const sorted=parts.map(Number).sort((a,b)=>a-b),count=sorted.length
 const median=(sorted[Math.floor((count-1)/2)]+sorted[Math.floor(count/2)])/2
 return {median,count,low:sorted[0],high:sorted.at(-1)}
}

export function identify_risk(tiers,ask){
 const active=tiers.filter(row=>row.probPct>0)
 if(!active.length)return null
 const top=Math.max(...active.map(row=>row.netPrice))
 const rest=active.filter(row=>row.netPrice<top)
 const weight=rest.reduce((sum,row)=>sum+row.probPct,0)
 const baseline=weight?rest.reduce((sum,row)=>sum+row.netPrice*row.probPct,0)/weight:top
 return {baseline,needed:ask<=baseline?0:ask>top?null:(ask-baseline)/(top-baseline),chance:100-weight}
}
