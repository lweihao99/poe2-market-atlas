-- Single-use isolated PoB session. Settings stay read-only. Interactive PoB owns renewal.
local json_lib=require('dkjson')
local function finish(data)
    local file=assert(io.open(output_path,'wb'))
    file:write(json_lib.encode(data))
    file:close()
end
main.userPath=poe_user_path
main.SaveSettings=function() end
main:LoadSettings(true)
main.api=nil
newBuild()
local api=main.api
if not api or not api.authToken or not api.refreshToken then
    return finish({error='login'})
end
if api.tokenExpiry<=os.time()+30 then return finish({error='renew'}) end
local pending
function LaunchSubScript(script_text,func_list,sub_list,url,header,body,protocol,proxy)
    if url~='https://api.pathofexile.com/character/poe2/example_exile' or body then
        pending=function() return '', 'interactive renewal required','' end
    else
        local task=assert(loadstring(script_text))
        pending=function() return task(url,header,nil,protocol,proxy,false) end
    end
    return 1
end
local file_open=io.open
io.open=function(name,mode)
    if name=='poe_api_response.json' then return nil end
    return file_open(name,mode)
end
local result
api:DownloadCharacter('poe2','example_exile',function(body,err)
    if err then
        result={error=err:find('429') and 'rate' or (err:find('renewal') or err==api.ERROR_NO_AUTH) and 'renew' or 'download'}
        return
    end
    local decoded=json_lib.decode(body or '')
    local char=decoded and decoded.character
    if not char or (char.name or ''):lower()~='example_exile' then result={error='character'};return end
    result={name=char.name,league=char.league,class=char.class,level=char.level,equipment=char.equipment,
        skills=char.skills,jewels=char.jewels,passives=char.passives}
end)
for attempt=1,2 do
    if not pending or result then break end
    local task=pending
    pending=nil
    local callback=launch.subScripts[1].callback
    launch.subScripts[1]=nil
    callback(task())
end
finish(result or {error='download'})
