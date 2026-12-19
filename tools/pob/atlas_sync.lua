-- Only active in the interactive PoB application, never in the calculation wrapper.
local atlas_next_check = 0
local function atlas_sync_tick(build_mode)
    if os.time() < atlas_next_check or not build_mode.importTab then return end
    atlas_next_check = os.time()+2
    local sync_dir = "__SYNC_DIRECTORY__/"
    local request_file = io.open(sync_dir.."request","r")
    if not request_file then return end
    local job_key = request_file:read("*l")
    request_file:close()
    if not job_key or not job_key:match("^%x+$") or #job_key~=32 then return end
    if not os.remove(sync_dir.."request") then return end
    local json_lib = require("dkjson")
    local function respond(result)
        local file_name=sync_dir..job_key
        local output_file=assert(io.open(file_name..".tmp","wb"))
        output_file:write(json_lib.encode(result))
        output_file:close()
        os.rename(file_name..".tmp",file_name..".json")
    end
    local import_tab=build_mode.importTab
    if not main.api or not main.api.authToken then return respond({error="login"}) end
    main.api:DownloadCharacter("poe2","example_exile",function(body,error_message,update_settings)
        if update_settings then import_tab:SaveApiSettings() end
        if error_message then
            return respond({error=error_message==main.api.ERROR_NO_AUTH and "login" or tostring(error_message):find("429") and "rate" or "download"})
        end
        local data=json_lib.decode(body or "")
        local character=data and data.character
        if not character or string.lower(character.name or "")~="example_exile" then return respond({error="character"}) end
        respond({name=character.name,league=character.league,class=character.class,level=character.level,
            equipment=character.equipment,passives=character.passives,jewels=character.jewels,skills=character.skills})
    end)
end
