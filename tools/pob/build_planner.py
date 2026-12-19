"""Install native PoE 2 build guides in the user's game directory."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import tempfile


def planner_directory():
    documents=ctypes.create_unicode_buffer(32768)
    if ctypes.windll.shell32.SHGetFolderPathW(None,5,None,0,documents):
        raise OSError('Documents folder unavailable')
    return Path(documents.value)/'My Games'/'Path of Exile 2'/'BuildPlanner'


def install_guide(build_code,directory=None):
    raw_bytes=build_code.encode('utf-8')
    if len(raw_bytes)>140000:
        raise ValueError('文件过大')
    guide=json.loads(build_code)
    if not isinstance(guide,dict) or not isinstance(guide.get('name'),str) or not guide['name'].strip():
        raise ValueError('缺少指引名称')
    passives=guide.get('passives',[])
    if not isinstance(passives,list) or not passives:
        raise ValueError('缺少天赋节点')
    for node in passives:
        node_id=node.get('id') if isinstance(node,dict) else node
        if not isinstance(node_id,str) or not node_id.strip():
            raise ValueError('天赋节点 ID 无效')
    folder=directory or planner_directory()
    folder.mkdir(parents=True,exist_ok=True)
    target=folder/('Atlas_'+hashlib.sha256(raw_bytes).hexdigest()[:20]+'.build')
    if target.is_symlink():
        raise ValueError('文件路径异常')
    if not target.exists():
        with tempfile.NamedTemporaryFile(dir=folder,delete=False) as temp_file:
            temp_path=Path(temp_file.name)
            temp_file.write(raw_bytes)
        try:
            if os.name=='nt':
                os.rename(temp_path,target)
            else:
                os.link(temp_path,target)
        finally:
            temp_path.unlink(missing_ok=True)
    if target.read_bytes()!=raw_bytes:
        raise ValueError('同名文件已被修改，已保留')
    return target.name
