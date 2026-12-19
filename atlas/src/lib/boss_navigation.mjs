export const boss_pages={overview:'门票决策',compare:'首领对比',sim:'收益模拟',loot:'掉落估值',records:'掉率记录'}

export function boss_location(search,catalog,preferred_key,fallback_index){
 const params=new URLSearchParams(search)
 const requested=params.get('boss_page')
 const page=Object.hasOwn(boss_pages,requested)?requested:'overview'
 const index=catalog.findIndex(entry=>entry.key===(params.get('boss')||preferred_key))
 return {page,index:index<0?fallback_index:index}
}

export function boss_path(current_url,page,entry){
 const url=new URL(current_url)
 url.searchParams.set('boss_page',page)
 url.searchParams.set('boss',entry.key)
 url.hash='boss'
 return url.pathname+url.search+url.hash
}
