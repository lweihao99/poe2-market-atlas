export function ticket_choice(row,settings){
 const {cost,gross,minutes,stress,ticket}=row
 const {time,expense,income}=settings
 if(![cost,ticket].every(x=>Number.isFinite(x)&&x>=0)||ticket>cost)return {title:'先核实门票成本',reason:'缺少可拆分的门票报价。已有的整场试算仍可在详情中查看。'}
 const net=Number.isFinite(gross)?gross-cost:null
 const hourly=net!=null&&minutes>0?net*60/minutes:null
 if(!Number.isFinite(expense)||Math.abs(expense)>1e9||![time,income].every(x=>Number.isFinite(x)&&x>=0&&x<=1e9))return {net,hourly,title:'补齐自刷条件',reason:'请填完整，时薪和用时不能为负。'}
 const farm=expense+time*income/60
 const saved=ticket-farm
 const limit=income>0?(ticket-expense)*60/income:null
 const own=net==null?null:net+saved
 const title=net==null?'先核实产出':row.thin?'先核价，再决定':net<=0?'有票优先卖':saved>0?'自刷拿票更省':saved<0?'直接买票更省':'两种成本相同'
 const reason=net==null?'可以比较拿票成本，缺价或掉落池不完整，暂不判断是否值得打。':
  row.thin?'门票或掉落报价需要复核，暂缓购票。':
  net<=0?'按当前试算，打掉一套票的收益低于直接卖票或与其持平。':
  stress<0?'收益依赖稀有掉落，先小批试打，避免囤票。':'比较基于当前假设，刷票时长和出售折价会影响结果。'
 return {net,hourly,farm,saved,limit,own,title,reason}
}
export function ticket_limits({cost,ticket,gross,minutes,stress},income){
 if(![ticket,cost,gross,income,minutes].every(value=>Number.isFinite(value)&&value>=0)||ticket>cost||minutes===0||income>1e9)return null
 const even=gross-(cost-ticket)
 const time_cost=income*minutes/60
 const target=even-time_cost
 const defensive=Number.isFinite(stress)?Math.min(target,ticket+stress-time_cost):null
 return {even,target,defensive,margin:defensive==null?null:defensive-ticket}
}

export function price_issue(quote,now=Date.now()){
 if(quote.unid)return ''
 const row=quote.row
 if(!row||!(quote.value>0))return '缺价'
 if(row.price_source==='manual')return '手填'
 if(row.market_corrupted)return '腐化替代'
 const age=now-Date.parse(row.updated_at)
 if(!Number.isFinite(age)||age>=3600000||age< -90000)return '报价过期'
 return row.listing?row.sample_count>=5?'':'挂单不足':row.volume_ex>=quote.value*5?'':'成交偏少'
}

export function ticket_screen(rows,{budget,runs,income,rule,verified}){
 const valid_budget=budget==null||Number.isFinite(budget)&&budget>=0
 if(!valid_budget||!Number.isInteger(runs)||runs<1||runs>200)return {error:'请检查预算，连刷场数应为 1 至 200 的整数。',matches:[]}
 if(rule!=='all'&&(!Number.isFinite(income)||income<0))return {error:'请先填写有效的目标时薪。',matches:[]}
 const matches=rows.filter(row=>{
  if(verified&&!row.verified)return false
  if(budget!=null&&(!Number.isFinite(row.cost)||row.cost<0||row.cost*runs>budget+1e-8))return false
  if(rule==='all')return true
  if(!Number.isFinite(row.hourly)||row.hourly<income)return false
  return rule==='target'||Number.isFinite(row.stress_hourly)&&row.stress_hourly>=income
 })
 return {matches}
}
