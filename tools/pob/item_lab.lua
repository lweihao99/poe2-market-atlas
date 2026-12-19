-- Full rebuilds keep item-granted skills and requirement calculations in sync.
local codec=require('dkjson')
local handle=assert(io.open(input_path,'rb'))
local request=assert(codec.decode(handle:read('*a')))
handle:close()
local function save(value)
  local file=assert(io.open(output_path,'wb'))
  file:write(codec.encode(value))
  file:close()
end
local function reset_build()
  loadBuildFromXML(request.xml,'Atlas equipment lab')
  build.calcsTab:BuildOutput()
end
reset_build()
local template=main.uniqueDB.list[request.name..', '..request.base]
if not template then return save({error='missing'}) end
if template.variantList and #template.variantList>1 and template.variantList[template.variant]~='Current' then return save({error='variants'}) end
local function make_item()
  local item=new('Item')
  local raw=template:BuildRaw()
  if type(item.Item)=='function' then item=item:Item(raw) else item=new('Item',raw) end
  for _,group in ipairs({'implicitModLines','explicitModLines','enchantModLines'}) do
    for _,mod in ipairs(item[group] or {}) do
      if mod.range then
        if type(mod.range)=='table' then
          for i in ipairs(mod.range) do mod.range[i]=0.5 end
        else mod.range=0.5 end
      end
    end
  end
  item:BuildAndParseRaw()
  item:BuildModList()
  return item
end
local function unknown(item)
  local lines={}
  for _,group in ipairs({'implicitModLines','explicitModLines','enchantModLines','runeModLines'}) do
    for _,mod in ipairs(item[group] or {}) do
      if mod.extra and item:CheckModLineVariant(mod) then table.insert(lines,mod.line) end
    end
  end
  return lines
end
local function snapshot()
  local stats={}
  local output=build.calcsTab.mainOutput
  for key,val in pairs(output) do
    if type(val)=='number' and math.abs(val)<1e99 and (key=='FireResist' or key=='ColdResist' or key=='LightningResist' or key=='ChaosResist' or key:find('MaximumHitTaken$')
      or (' CombinedDPS TotalDPS TotalEHP Life EnergyShield Armour Evasion ReqStr ReqDex ReqInt Str Dex Int ManaUnreserved ManaCost ManaRegenRecovery SpiritUnreserved BlockChance '):find(' '..key..' ',1,true)) then
      stats[key]=val
    end
  end
  local skill=build.calcsTab.mainEnv.player.mainSkill
  stats.skill=skill and skill.activeEffect.grantedEffect.name or ''
  return stats
end
local example=make_item()
if not example.base or example.baseName~=request.base or example.rarity~='UNIQUE' then return save({error='missing'}) end
local result={before=snapshot(),rows={},unsupported=unknown(example),level=example.levelReq or tonumber(template:BuildRaw():match('LevelReq: (%d+)')),quality=example.quality}
local set=build.itemsTab.activeItemSet
local suffix=assert(({'',' Swap',' Set 3'})[tonumber(set.weaponSet) or (set.useSecondWeaponSet and 2 or 1)])
local slots={}
for _,slot in ipairs(build.itemsTab.orderedSlots) do
  local old=build.itemsTab.items[slot.selItemId]
  if old and not slot.inactive and slot:IsShown() and build.itemsTab:IsItemValidForSlot(example,slot.slotName)
    and (not slot.slotName:match('^Weapon') or (old.type==example.type and slot.slotName:match('^Weapon %d(.*)$')==suffix)) then
    table.insert(slots,slot.slotName)
  end
end
if #slots==0 then return save({error='slot'}) end
local function skills_on(item)
  local names={}
  for _,skill in ipairs(item.grantedSkills or {}) do
    local entry=data.skills[skill.skillId]
    table.insert(names,(entry and entry.name or skill.skillId)..' Lv.'..tostring(skill.level or '?'))
  end
  table.sort(names)
  return table.concat(names,', ')
end
local function measure(name)
  local tab=build.itemsTab
  local slot=tab.slots[name]
  local original=tab.items[slot.selItemId]
  local other={}
  for key,entry in pairs(tab.slots) do
    if key~=name and not entry.inactive and tab.items[entry.selItemId] then other[key]=entry.selItemId end
  end
  local item=make_item()
  tab:AddItem(item,true)
  slot:SetSelItemId(item.id)
  -- PoB may rebuild granted skill groups during the first pass.
  build.calcsTab:BuildOutput()
  build.calcsTab:BuildOutput()
  local lost={}
  for key,id in pairs(other) do
    if not tab.slots[key] or tab.slots[key].inactive or tab.slots[key].selItemId~=id then table.insert(lost,key) end
  end
  return {slot=name,original=original.name,original_unique=original.rarity=='UNIQUE',previous_unknown=unknown(original),
    granted_before=skills_on(original),granted_after=skills_on(item),after=snapshot(),lost=lost,invalid=slot.selItemId~=item.id}
end
for _,name in ipairs(slots) do
  local ok,row=pcall(measure,name)
  if ok then table.insert(result.rows,row) else table.insert(result.rows,{slot=name,error=true}) end
  reset_build()
  local check=snapshot()
  for _,key in ipairs({'CombinedDPS','TotalEHP','SpiritUnreserved','skill'}) do
    if check[key]~=result.before[key] then return save({error='control'}) end
  end
end
save(result)
