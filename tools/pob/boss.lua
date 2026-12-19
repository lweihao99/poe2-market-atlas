local codec=require('dkjson')
local handle=assert(io.open(input_path,'rb'))
local request=assert(codec.decode(handle:read('*a')))
handle:close()
loadBuildFromXML(request.xml,'Atlas boss')
local groups=build.skillsTab.socketGroupList
local index=build.mainSocketGroup
local group=groups[index]
local gems=group.gemList
local config=build.configTab.configSets[build.configTab.activeConfigSetId].input
for _,entry in ipairs(groups) do
  local gem=entry.gemList and entry.gemList[1]
  if gem and ({['Slicing Winds']=true,['Infernal Cry']=true,['Ferocious Roar']=true,Pounce=true})[gem.nameSpec] then gem.enabled=false end
end
config.enemyIsBoss='Pinnacle'
config.enemyLevel=82
config.enemyDistance=10
config.conditionKilledRecently=false
config.useFrenzyCharges=false
config.usePowerCharges=false
config.useEnduranceCharges=false
config.momentumDamage=false
config.conditionEnemyBleeding=false
config.conditionParriedRecently=false
local results={}
local function snapshot(stats)
  local out={}
  for k,v in pairs(stats) do
    if type(v)=='number' and math.abs(v)<1e99 then out[k]=v end
  end
  return out
end
-- JEWEL_PATHS
local function run(rage,parried)
  config.multiplierRage=rage
  config.parryActive=parried
  build.mainSocketGroup=index
  build.skillsTab:ProcessSocketGroup(group)
  build.configTab:BuildModList()
  build.calcsTab:BuildOutput()
  local calcs,stats=build.calcsTab:GetMiscCalculator()
  assert(build.calcsTab.mainEnv.player.mainSkill.activeEffect.srcInstance==gems[1])
  assert(math.abs(stats.TotalDPS-build.calcsTab.mainOutput.TotalDPS)<.01)
  return snapshot(stats),calcs
end
results.main=gems[1].nameSpec
results.set=build.itemsTab.activeItemSet.weaponSet
results.rows={}
local function measure(choice,changed)
  local base,calc=run(0,false)
  if changed then
    local supported=false
    for _,effect in ipairs(build.calcsTab.mainEnv.player.mainSkill.effectList) do
      if effect.srcInstance==changed and not effect.superseded then supported=true end
    end
    if not supported then return end
  end
  local row={base=base,choice=choice,paths={}}
  local function paths(calculator,scenario)
    if passive_plans then measure_plans(row,calculator,scenario) end
    if request.crafts then
      row.crafts=row.crafts or {}
      for i,entry in ipairs(request.crafts) do
        local trial=row.crafts[i] or {}
        row.crafts[i]=trial
        local ok,stats=pcall(function()
          local slot_name=entry.slot
          if slot_name:match('Weapon') then
            if tonumber(results.set)==1 then return row[scenario] end
            slot_name=slot_name..' Swap'
          end
          local slot=build.itemsTab.slots[slot_name]
          local current=slot and build.itemsTab.items[slot.selItemId]
          local item=new('Item')
          if type(item.Item)=='function' then item=item:Item(entry.raw) else item=new('Item',entry.raw) end
          if not item or not item.base or item.baseName~=entry.base then
            trial.error='PoB2 未识别底材'
            return
          end
          if not current or slot.inactive or (slot_name:match('Weapon') and current.type~=item.type)
            or not build.itemsTab:IsItemValidForSlot(item,slot_name) then
            trial.error='与当前武器类型或栏位不匹配'
            return
          end
          for _,key in ipairs({'implicitModLines','explicitModLines','enchantModLines'}) do
            for _,line in ipairs(item[key] or {}) do
              -- Single boss scenario explicitly has no recent kill.
              if line.extra and item:CheckModLineVariant(line) and line.line~='Intimidate enemies in your Presence on kill' then
                trial.error='PoB2 未解析 '..line.line:sub(1,90)
                return
              end
            end
          end
          if #(item.explicitModLines or {})==0 then return end
          return snapshot(calculator({repSlotName=slot_name,repItem=item},true))
        end)
        if ok and stats then trial[scenario]=stats else trial.error=trial.error or '属性解析或换装计算失败' end
      end
    end
    for i,ids in ipairs(request.paths or {}) do
      local added={}
      for _,id in ipairs(ids) do
        local node=build.spec.nodes[id]
        assert(node and not node.alloc and not node.ascendancyName)
        added[node]=true
      end
      row.paths[i]=row.paths[i] or {}
      row.paths[i][scenario]=snapshot(calculator({addNodes=added},true))
    end
  end
  paths(calc,'base')
  row.rage,calc=run(999,false)
  paths(calc,'rage')
  if choice==1 then
    row.parry=run(0,true)
    row.both=run(999,true)
    row.supports={}
    for i=2,#gems do if gems[i].enabled~=false then table.insert(row.supports,gems[i].nameSpec) end end
    row.quality=gems[1].quality
  end
  table.insert(results.rows,row)
end
-- Apply both skill groups to both weapon sets, including support-colour thresholds.
local function insert_support(target,before,after,undo)
  if not after then return end
  local _,spec=build.skillsTab:FindSkillGem(after)
  assert(spec and spec.name==after and spec.grantedEffect.support and spec.Tier>0)
  local slot=nil
  for i=2,#target.gemList do
    local gem=target.gemList[i]
    if gem.nameSpec==before and gem.enabled~=false then slot=i
    elseif gem.gemData and gem.gemData.gemFamily==spec.gemFamily then error('Duplicate family') end
  end
  assert(slot)
  local list=target.gemList
  local old=list[slot]
  table.insert(undo,function()
    list[slot]=old
    build.skillsTab:ProcessSocketGroup(target)
  end)
  list[slot]={gemId=spec.id,nameSpec=after,level=1,quality=0,enabled=true,enableGlobal1=true,enableGlobal2=true}
  build.skillsTab:ProcessSocketGroup(target)
  return list[slot]
end
for n,choice in ipairs(request.choices) do
  local undo={}
  local ok=pcall(function()
    local engage=insert_support(groups[request.engage],'Lifetap',choice.engage,undo)
    local attack=insert_support(groups[request.attack],choice.remove,choice.add,undo)
    measure(n,index==request.engage and engage or (index==request.attack and attack or nil))
  end)
  for _,restore in ipairs(undo) do restore() end
  if not ok then results.failed=(results.failed or 0)+1 end
end
local restored=run(0,false)
for _,k in ipairs({'TotalDPS','TotalEHP','LifeCost','ManaCost','LifeLeechRateTotal','SpiritUnreserved'}) do
  assert(math.abs((restored[k] or 0)-(results.rows[1].base[k] or 0))<.001)
end
local file=assert(io.open(output_path,'wb'))
file:write(codec.encode(results))
file:close()
