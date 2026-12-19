local json_lib=require('dkjson')
local input_file=assert(io.open(input_path,'rb'))
local character=assert(json_lib.decode(input_file:read('*a')))
input_file:close()
character.jewels=character.jewels or {}
for _,key in ipairs({'skill_overrides','specialisations','jewel_data'}) do
    character.passives[key]=character.passives[key] or {}
end
-- Recent characters expose selected quest options as overrides outside the passive tree.
-- Pass only exact, complete option matches to PoB. Never guess unreported boss rewards.
local function clean(line)
    return escapeGGGString(line):lower():gsub('%s+', ' '):match('^%s*(.-)%s*$')
end
local passives=character.passives
local quest_stats=passives.quest_stats or {}
passives.quest_stats=quest_stats
local function append_rewards()
    local tree=main:LoadTree(latestTreeVersion)
    local seen={}
    for _,line in ipairs(quest_stats) do seen[clean(line)]=true end
    for id,info in pairs(passives.skill_overrides) do
        if not tree.nodes[tonumber(id)] and info.stats then
            local match=clean(table.concat(info.stats,' '))
            for _,quest in ipairs(data.questRewards or {}) do
                for _,option in ipairs(quest.Options or {}) do
                    if quest.useConfig and clean(option)==match then
                        for _,line in ipairs(info.stats) do
                            if not seen[clean(line)] then
                                table.insert(quest_stats,line)
                                seen[clean(line)]=true
                            end
                        end
                    end
                end
            end
        end
    end
end
newBuild()
append_rewards()
loadBuildFromJSON(character,character)
build.calcsTab:BuildOutput()
local output_file=assert(io.open(output_path,'wb'))
output_file:write(build:SaveDB("code"))
output_file:close()
