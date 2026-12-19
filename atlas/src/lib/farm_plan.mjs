import {route_comparison} from './run_stats.mjs'

const routes=[
 ['expedition','探险','Expedition','Expedition Logbook',0,'爆破先覆盖增益遗物，再引爆符文怪群。逐个检查免疫词缀，避开主伤害免疫。','Irradiated'],
 ['breach','裂隙','Breach','Breach Splinter',0,'选开阔地，清掉周边再开裂隙，沿边缘移动清怪。清不完就不要叠迷雾。','Delirium'],
 ['delirium','迷雾','Delirium','Simulacrum Splinter',0,'选直线少回头的地形，先赶路清密集区，回头再拾取。频繁断雾时撤掉副牌。','Breach'],
 ['abyss','深渊','Abyss','Ancient Jawbone',0,'先清周边，再跟随裂口分段击杀。注意地面伤害，罕见产出默认不计。','Irradiated'],
 ['ritual','祭坛','Ritual','Omen of Whittling',0,'先核对场地与祭坛词缀，再逐个清理。优先保留高价奖励，延期物品不计实收。','Irradiated']
]
export function build_fit(report,league,now=Date.now()){
 const age=now-Date.parse(report?.generated_at)
 const unknown={label:'本季暂无近 72 小时角色报告',safe:false,fast:false,reliable:false,skills:[],stats:{},deficits:[]}
 if(report?.league!==league||!(age>=-300000&&age<=72*3600000))return unknown
 const stats=report.baseline??{},gaps=report.import_gaps??{}
 const skills=Array.from(new Set([report.main_skill,...(report.current_profile?.skill_names??[]),...(gaps.skills??[])].filter(Boolean)))
 const fast=skills.some(name=>/Rending Dash|Slicing Winds|Lightning Arrow|Spark|Ice Shot|Whirling Blades|Flicker Strike|Pounce/i.test(name))
 const reliable=!gaps.items?.length&&!gaps.skills?.length&&!gaps.nodes?.length&&[stats.FullDPS,stats.TotalDPS,stats.CombinedDPS].some(x=>Number.isFinite(x)&&x>0)&&stats.SpiritUnreserved>=0
 const elements=[['Fire','火'],['Cold','冰'],['Lightning','电'],['Chaos','混沌']]
 const deficits=elements.map(([id,label])=>({id,label,value:stats[id+'Resist']})).filter(row=>Number.isFinite(row.value)&&row.value<75).sort((a,b)=>a.value-b.value)
 const safe=reliable&&elements.slice(0,3).every(([id])=>stats[id+'Resist']>=75)
 return {label:report.build_name||report.class_name,main:report.main_skill,weapon_set:report.weapon_set,stats,deficits,skills,fast,safe,reliable}
}

export const tablet_names={Irradiated:'辐照',Breach:'裂隙',Delirium:'迷雾',Expedition:'探险',Abyss:'深渊',Ritual:'祭坛'}
export const variants={Magic:'魔法',Rare:'稀有',Normal:'普通'}
const numbers=['uses','second_uses','stone','roll','minutes','clear','sale','count','other','alchemy','chaos']
function value_of(draft,key,fallback){
 return draft[key]===''?NaN:Number(draft[key]??fallback)
}
function quote_for(items,name,league,now){
 const found=items.filter(row=>row.league===league&&row.name===name&&row.unit==='exalted'&&!row.market_corrupted&&(!row.price_source||row.price_source==='poe.ninja'))
 if(found.length!==1)return null
 const row=found[0],value=row.plan_price_ex??row.avg_price,age=now-Date.parse(row.updated_at)
 if(!Number.isFinite(value)||value<=0||!(age>=-120000&&age<3600000))return null
 return {value,at:row.updated_at,thin:row.market_group==='PrecursorTablets'?!(row.sample_count>=10):row.volume_ex!=null&&row.volume_ex<=0,listings:row.sample_count}
}
function select_tablet(quote,base,requested){
 const options=Object.keys(variants).map(variant=>({variant,quote:quote(base+' Tablet ['+variant+']')}))
 const priced=options.filter(row=>row.quote).sort((a,b)=>Number(a.quote.thin)-Number(b.quote.thin)||a.quote.value-b.quote.value)
 const selected=options.find(row=>row.variant===requested)??priced[0]??options[0]
 return {...selected,options,price:selected.quote?.value??null}
}
export function community_samples(packet,league,base,setup,quote,now){
 if(!packet||packet.league!==league)return []
 const rows=[...(packet.notes||[]),...(packet.sources||[]).flatMap(feed=>feed.records||[])]
 const seen=new Set(),reports=[]
 for(const row of rows){
  if(row.base!==base||row.league!==league||!Number.isSafeInteger(row.maps)||row.maps<=0||!row.drops?.length)continue
  const lines=row.drops.map(drop=>{
   const market=quote(drop.name),each=drop.total/row.maps
   const value=market&&!market.thin?market.value:null
   return {...drop,each,value,amount:each===0?0:value===null?null:each*value}
  }).sort((a,b)=>(b.amount??0)-(a.amount??0))
  const fingerprint=JSON.stringify([row.setup,row.maps,lines.map(line=>[line.name,line.total]).sort()])
  if(seen.has(fingerprint))continue
  seen.add(fingerprint)
  const priced=lines.filter(line=>line.amount!==null)
  const sum=priced.length?priced.reduce((total,line)=>total+line.amount,0):null
  const same=row.setup&&row.setup.split('+').sort().join('+')===setup.split('+').sort().join('+')
  const age=now-row.checked
  const status=row.source==='reviewed'?'仅记录两种预兆':row.stale||!(age>=0&&age<86400000)?'来源待复核':
    !same?'碑牌组合不同或不明':!row.comparable?'配置或耗材未核实':row.maps<30?'少于 30 张':
    priced.length!==lines.length?'部分掉落缺价':lines.length<2?'产出种类不足':''
  reports.push({...row,lines,sum,status,missing:lines.length-priced.length,stress_sum:sum==null?null:sum-(lines[0].amount??0)})
 }
 return reports.sort((a,b)=>Number(!!a.status)-Number(!!b.status)||b.maps-a.maps)
}
export function plan_routes(items,league,sessions,fit,now=Date.now(),prefs={},packet=null){
 const quote=name=>quote_for(items,name,league,now)
 const alchemy=quote('Orb of Alchemy'),chaos=quote('Chaos Orb')
 return routes.map(([key,title,base,target,count,guide,addon])=>{
  const draft=prefs[key]??{}
  const setup=base+(draft.pair?'+'+addon:'')
  const exact=route_comparison(sessions.filter(row=>row.setup===setup),league,now).find(r=>r.strategy===key)
  const observed=exact
  const history=exact?.sufficient?exact:null
  const main=select_tablet(quote,base,draft.variant)
  const side=select_tablet(quote,addon,draft.side_variant)
  const target_quote=quote(target),unit=target_quote?.value??null
  const pair=!!draft.pair,personal=!!history&&draft.personal!==false
  const defaults={stone:0,roll:0,alchemy:alchemy||items.some(item=>item.market_group)?1:0,chaos:0,uses:10,second_uses:10,minutes:5,clear:100,sale:90,count,other:0}
  const settings=Object.fromEntries(numbers.map(field=>[field,value_of(draft,field,defaults[field])]))
  const samples=community_samples(packet,league,base,setup,quote,now)
  const manual=!personal&&draft.manual===true
  const community=!manual&&!personal&&samples.length&&!samples[0].status?samples[0]:null
  Object.assign(settings,{personal,pair,manual,community,waiting:!personal&&!community&&!manual})
  const quotes=[main.quote,!personal&&!community&&target_quote,pair&&side.quote,settings.alchemy&&alchemy,settings.chaos&&chaos].filter(Boolean)
  const thin=quotes.some(entry=>entry.thin)
  const suitable=key==='expedition'||key==='breach'&&fit.reliable&&fit.fast&&fit.safe||fit.safe&&(key!=='delirium'||fit.fast)
  const route={key,title,setup,samples,exact:!!exact,base,addon,guide,target,unit,price:main.price,second:side.price,main,side,alchemy,chaos,observed,history,suitable,settings,defaults,thin,
   oldest:quotes.length?Math.min(...quotes.map(q=>Date.parse(q.at))):null}
  const result=map_projection(route,settings)
  const viable=!result.error&&(!!unit||!!community||personal)&&!thin
  const stress=community&&!result.error?60*(community.stress_sum*settings.sale*settings.clear/10000-result.cost)/settings.minutes:history&&result.cost!=null?60*(history.stress_receipts-result.cost*history.stress_maps)/history.stress_minutes:null
  const stable=personal&&stress>0&&result.net>0&&history.stress>0&&history.hourly>0
  const accessible=!pair||fit.safe
  const trial=key==='expedition'||fit.safe&&fit.fast
  // Compare only like setups. Do not rank hypothetical returns or partial reports.
  const priority=!viable?0:!accessible?1:stable&&(suitable||!fit.reliable)?6:!suitable?1:personal&&!stable?2:community?(stress>0?5:2):trial&&key==='breach'?4:3
  return {...route,result,viable,priority,stress,cost:result.cost}
 }).sort((a,b)=>b.priority-a.priority||(b.priority>=5?b.stress-a.stress:0)||(a.cost??Infinity)-(b.cost??Infinity))
}

export function map_projection(route,settings){
 const {price,second,unit,history}=route
 const {pair,uses,second_uses,stone,roll,minutes,clear,sale,count,other,personal,alchemy=0,chaos=0}=settings
 const actual=personal&&history?.sufficient
 const {community,waiting}=settings
 const inputs=actual?[stone,roll,alchemy,chaos]:[stone,roll,alchemy,chaos,minutes,clear,sale,...(community||waiting?[]:[count,other])]
 if(!inputs.every(x=>Number.isFinite(x)&&x>=0&&x<=1e9)||!actual&&(minutes<=0||clear>100||sale>100)||
 ![uses,...(pair?[second_uses]:[])].every(x=>Number.isInteger(x)&&x>=1&&x<=10))return {error:'请检查金额、分钟、次数（1–10）和百分比（0–100）'}
 if(price==null||pair&&second==null)return {error:'碑牌缺价或报价超过 1 小时，请刷新、改选品质或移除副牌'}
 if(alchemy&&!route.alchemy||chaos&&!route.chaos)return {error:'洗图通货报价缺失，刷新行情或改用手填成本'}
 const extra=pair?second/second_uses:0
 const materials=alchemy*(route.alchemy?.value??0)+chaos*(route.chaos?.value??0)
 const cost=price/uses+extra+stone+roll+materials
 const factor=clear*sale/10000
 const needed=!actual&&!community&&unit&&factor?Math.max(0,Math.ceil((10*cost/factor-(waiting?0:other))/unit)):null
 const gross=actual?history.receipt_per_map:waiting?null:community?community.sum*factor:count&&!unit?null:(other+count*(unit??0))*factor/10
 const net=gross==null?null:gross-cost
 return {cost,gross,net,needed,materials,main_cost:price/uses,hourly:net==null?null:60*net/(actual?history.minutes_per_map:minutes),
  without_target:actual||community||waiting?null:other*factor/10-cost,extra:pair?extra:null}
}
