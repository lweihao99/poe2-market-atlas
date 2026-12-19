import {jewel_quote} from './jewel_catalog.mjs'

export function sale_options(books,league,name,row,presets,now=Date.now()){
 const candidates=presets.filter(item=>item.itemName===name)
 const preset=candidates.find(item=>item.base===row?.base_type)??(!row?.base_type&&candidates.length===1?candidates[0]:null)
 const bases=new Set(Object.values(books).flatMap(book=>book?.league===league?book.rows.filter(item=>item.name===name).map(item=>item.base):[]))
 const base=row?.base_type||preset?.base||(bases.size===1?[...bases][0]:null)
 const variant=(preset?.dropsCorrupted??row?.market_corrupted)?'corrupted':'standard'
 const quote=key=>jewel_quote(books[key],{itemName:name,base},league,key,now)
 return {name,preset,base,variant,unid:quote('unidentified'),finished:quote(variant)}
}

// Observed outcomes only. Trim one best roll to test sensitivity to lucky outliers.
export function identify_decision(unid,draft,rate,now=Date.now()){
 if(!unid?.usable||!Number.isFinite(unid.median)||unid.median<=0)return {label:'先核价',reason:unid?.reason||'未核实未鉴定交易'}
 const floor={label:'保留未鉴定',reason:'缺少近期分档实测，优先锁定售价'}
 const friction=Number(draft?.sellingFrictionPct??0)
 if(!draft?.measured||!Array.isArray(draft.outcomes)||!(rate>0)||!(friction>=0&&friction<100)||
    !(draft.edited<=now&&now-draft.edited<72*3600000))return floor
 let n=0,total=0,best=0
 for(const item of draft.outcomes){
  const count=draft.counts?.[item.id]??0
  if(!count)continue
  if(!Number.isSafeInteger(count)||count<0||!Number.isFinite(item.customPriceDiv)||item.customPriceDiv<0)return floor
  const stamp=draft.price_times?draft.price_times[item.id]:draft.edited
  if(!Number.isFinite(stamp)||stamp>now||now-stamp>=72*3600000)return {...floor,reason:'有分档单价未核实或超过 72 小时，请逐档更新'}
  const value=item.customPriceDiv*rate*(1-friction/100)
  total+=value*count
  best=Math.max(best,value)
  n+=count
 }
 if(n<30)return {...floor,reason:'实测 '+n+' / 30 件，样本不足'}
 const stress=(total-best)/(n-1)
 const label=stress>1.1*unid.median?'可考虑自鉴':'卖未鉴定'
 return {label,n,mean:total/n,stress,reason:'个人 '+n+' 件，去掉最好一件后须比未鉴定中位价高 10%'}
}
