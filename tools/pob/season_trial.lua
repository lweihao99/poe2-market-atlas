local codec=require('dkjson')
local handle=assert(io.open(input_path,'rb'))
local request=assert(codec.decode(handle:read('*a')))
handle:close()
loadBuildFromXML(request.xml,'Season trial')
local group=assert(build.skillsTab.socketGroupList[build.mainSocketGroup])
local gem=assert(group.gemList[1])
local config=build.configTab.configSets[build.configTab.activeConfigSetId].input
build.configTab.configSets[build.configTab.activeConfigSetId].customModsList={}
for key,value in pairs(config) do
 if key:match('^condition') and type(value)=='boolean' then config[key]=false end
end
local result={skill=gem.nameSpec,level=build.characterLevel,weapon=build.itemsTab.activeItemSet.weaponSet}
local function scenario(boss)
 config.enemyIsBoss=boss and 'Pinnacle' or 'None'
 config.enemyLevel=request.enemy_level
 config.conditionKilledRecently=false
 config.conditionCritRecently=false
 config.useFrenzyCharges=false
 config.usePowerCharges=false
 config.useEnduranceCharges=false
 config.multiplierRage=0
 config.customMods=''
 build.configTab:BuildModList()
 build.calcsTab:BuildOutput()
 local _,stats=build.calcsTab:GetMiscCalculator()
 local player=build.calcsTab.mainEnv.player
 local main=player.mainSkill
 result.selected=main.activeEffect.srcInstance==gem
 result.flags={}
 for _,key in ipairs({'Area','Projectile','Minion','Melee','Movement','Chaining','Totem','Trigger','Channel','Duration'}) do
  if main.skillTypes[SkillType[key]] then result.flags[key]=true end
 end
 local out={}
 for _,key in ipairs({'TotalDPS','CombinedDPS','FullDPS','Life','EnergyShield','TotalEHP','PhysicalMaximumHitTaken','FireMaximumHitTaken','LightningMaximumHitTaken','ColdMaximumHitTaken','EffectiveMovementSpeedMod','Speed','AreaOfEffectRadius','ProjectileCount','ChainCount','FireResist','ColdResist','LightningResist','ChaosResist','SpiritUnreserved','ManaUnreserved','ManaRegen','ManaCost','ManaCostPerSecond','Str','Dex','Int','ReqStr','ReqDex','ReqInt','Armour','Evasion'}) do
  local value=stats[key]
  if type(value)=='number' and math.abs(value)<1e90 then out[key]=value end
 end
 return out
end
result.map=scenario(false)
result.boss=scenario(true)
if (result.boss.SpiritUnreserved or 0)<0 and request.quest_flags then
 local assumed=0
 for key,amount in pairs(request.quest_flags) do
  if config[key]==false then
   config[key]=true
   assumed=assumed+amount
  end
 end
 if assumed>0 then
  result.original_spirit=result.boss.SpiritUnreserved
  result.map=scenario(false)
  result.boss=scenario(true)
  result.assumed=assumed
 end
end
-- A small stat repair is a separate hypothetical, never modify the author's XML.
local mods={}
local deficits={}
for key,label in pairs({Str='Strength',Dex='Dexterity',Int='Intelligence'}) do
 local need=(result.boss['Req'..key] or 0)-(result.boss[key] or 0)
 if need>0 and need<=12 then
  deficits[key]=need
  table.insert(mods,'+'..need..' to '..label)
 end
end
if #mods>0 and (result.boss.SpiritUnreserved or -1)>=0 then
 local set=build.configTab.configSets[build.configTab.activeConfigSetId]
 set.customModsList={{title='Attribute scenario',enabled=true,text=table.concat(mods,'\n')}}
 local after_map=scenario(false)
 local after_boss=scenario(true)
 local valid=true
 for key,need in pairs(deficits) do
  if after_boss[key]<result.boss[key]+need then valid=false end
 end
 if valid then
  result.deficits=deficits
  result.map=after_map
  result.boss=after_boss
 end
end
local output=assert(io.open(output_path,'wb'))
output:write(codec.encode(result))
output:close()
