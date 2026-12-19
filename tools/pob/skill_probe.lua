-- Independent calls use the native calculator; no gear or reserve changes.
local codec=require('dkjson')
local handle=assert(io.open(input_path,'rb'))
local request=assert(codec.decode(handle:read('*a')))
handle:close()
loadBuildFromXML(request.xml,'Atlas skill probe')
build.calcsTab:BuildOutput()
local calculate,base=build.calcsTab:GetMiscCalculator()
local rows={}
local active=build.itemsTab.activeItemSet.weaponSet or (build.itemsTab.activeItemSet.useSecondWeaponSet and 2 or 1)
for index,group in ipairs(build.skillsTab.socketGroupList) do
    local gem=group.gemList and group.gemList[1]
    if gem and group.enabled~=false and index<=40 then
        local ok,stats=pcall(calculate,{mainSocketGroup=index},false)
        if ok and stats then
            local dps=stats.CombinedDPS or stats.TotalDPS or 0
            if dps>0 and dps<1e100 then
                table.insert(rows,{index=index,name=gem.nameSpec,dps=dps})
            end
        end
    end
end
local file=assert(io.open(output_path,'wb'))
file:write(codec.encode({rows=rows,weapon_set=active,remaining=base.SpiritUnreserved}))
file:close()
