from pathlib import Path
import hashlib
from analyze import get_pob_path

def install_extension():
    folder=Path(__file__).resolve().parent
    work_dir=folder.parents[1]/'.local-pob'/'character-sync'
    work_dir.mkdir(exist_ok=True,parents=True)
    target=Path(get_pob_path())/'Modules'/'Build.lua'
    original=target.read_bytes()
    marker=b'function buildMode:OnFrame(inputEvents)'
    if b'local function atlas_sync_tick' in original:return
    assert original.count(marker)==1
    backup=work_dir/('Build-'+hashlib.sha256(original).hexdigest()[:16]+'.lua.bak')
    if not backup.exists():backup.write_bytes(original)
    assert backup.read_bytes()==original
    source=(folder/'atlas_sync.lua').read_text(encoding='utf8').replace('__SYNC_DIRECTORY__',work_dir.as_posix())
    updated=original.replace(marker,source.encode()+b'\n'+marker+b'\n\tif not atlas_headless then pcall(atlas_sync_tick,self) end')
    temp_path=target.with_suffix('.atlas-tmp')
    temp_path.write_bytes(updated)
    temp_path.replace(target)
    print(backup)

if __name__=='__main__':install_extension()
