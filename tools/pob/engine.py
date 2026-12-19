"""Run the installed PoB 2 LuaJIT engine, isolated from the user's settings."""
import ctypes
import json
import os
import sys
from pathlib import Path

def run_engine(pob_path, input_path, output_path, profile_path, mode='simulation'):
    pob_path = Path(pob_path).resolve()
    script_path = Path(__file__).resolve().parent
    os.add_dll_directory(str(pob_path))
    os.chdir(pob_path)
    lua_api = ctypes.CDLL(str(pob_path / 'lua51.dll'))
    lua_api.luaL_newstate.restype = ctypes.c_void_p
    lua_api.luaL_openlibs.argtypes = [ctypes.c_void_p]
    lua_api.luaL_loadstring.argtypes = [ctypes.c_void_p,ctypes.c_char_p]
    lua_api.lua_pcall.argtypes = [ctypes.c_void_p,ctypes.c_int,ctypes.c_int,ctypes.c_int]
    lua_api.lua_tolstring.argtypes = [ctypes.c_void_p,ctypes.c_int,ctypes.c_void_p]
    lua_api.lua_tolstring.restype = ctypes.c_char_p
    lua_api.lua_close.argtypes = [ctypes.c_void_p]
    lua_state = lua_api.luaL_newstate()
    lua_api.luaL_openlibs(lua_state)
    wrapper_source = (script_path/'vendor/HeadlessWrapper.lua').read_text(encoding='utf-8').replace('#@','',1)
    # The official wrapper is pinned to v0.23.1; keep upstream names unchanged.
    wrapper_source = wrapper_source.replace('dofile("Launch.lua")', '\n'.join([
        'function GetUserPath() return '+json.dumps(Path(profile_path).as_posix())+' end',
        'atlas_headless = true',
        'arg = {}',
        'package.path = "lua/?.lua;lua/?/init.lua;?.lua;" .. package.path',
        'dofile("Launch.lua")',
    ]))
    wrapper_source = wrapper_source.replace('io.read("*l")','error(mainObject.promptMsg)')
    mode_script={'character':'import_character.lua','simulation':'calculate.lua','sync':'sync_character.lua','season':'season_trial.lua','probe':'skill_probe.lua','boss':'boss.lua','lab':'item_lab.lua'}[mode]
    if mode=='sync':
        # Only the installed PoB downloader runs in this separate process.
        from build_planner import planner_directory
        user_path=planner_directory().parents[2]
        wrapper_source=wrapper_source.replace('dofile("Launch.lua")', 'require=l_require\ndofile("Launch.lua")')
        wrapper_source=wrapper_source.replace('runCallback("OnInit")', 'function ConPrintf(...) end\nrunCallback("OnInit")')
        wrapper_source+='\npoe_user_path='+json.dumps((user_path/'Path of Building (PoE2)').as_posix()+'/')
    lua_source = wrapper_source+'\ninput_path='+json.dumps(Path(input_path).as_posix())+'\noutput_path='+json.dumps(Path(output_path).as_posix())+'\n'+(script_path/mode_script).read_text(encoding='utf-8')
    if mode=='boss':
        lua_source=lua_source.replace('-- JEWEL_PATHS', (script_path/'jewel_paths.lua').read_text(encoding='utf-8'))
    if mode=='simulation':
        lua_source=lua_source.replace('-- POE2_DECISIONS', (script_path/'decisions.lua').read_text(encoding='utf-8'))
    try:
        run_status = lua_api.luaL_loadstring(lua_state,lua_source.encode()) or lua_api.lua_pcall(lua_state,0,0,0)
        if run_status:
            raise RuntimeError(lua_api.lua_tolstring(lua_state,-1,None).decode(errors='replace'))
    finally:
        lua_api.lua_close(lua_state)

if __name__ == '__main__':
    run_engine(*sys.argv[1:])
