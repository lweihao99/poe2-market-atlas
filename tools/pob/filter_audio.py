"""Local PoE2 audio pass. Keep the upstream visibility and visual rules intact."""
import re
from pathlib import Path

voice_names={
    'Mirror of Kalandra':'卡兰德的魔镜','Divine Orb':'神圣石','Exalted Orb':'崇高石',
    'Chaos Orb':'混沌石','Vaal Orb':'瓦尔宝珠','Regal Orb':'富豪石',
    'Orb of Alchemy':'点金石','Orb of Annulment':'剥离石',
    "Perfect Jeweller's Orb":'完美工匠石',"Gemcutter's Prism":'棱镜',
}
voice_volumes={'Mirror of Kalandra':300,'Divine Orb':300,'Chaos Orb':175,'Exalted Orb':150}
block_start=re.compile(r'(?m)^(?=(?:Show|Hide|Minimal)\b)')
base_line=re.compile(r'(?m)^[ \t]*BaseType[ \t]+==[ \t]+((?:"[^"\n]+"[ \t]*)+)(?:#[^\n]*)?$')
audio_line=re.compile(r'(?m)^[ \t]*(?:PlayAlertSound(?:Positional)?|CustomAlertSound(?:Optional)?|DisableDropSound(?:IfAlertSound)?|EnableDropSound(?:IfAlertSound)?)\b[^\n]*\n?')
continue_line=re.compile(r'(?m)^[ \t]*Continue\b')


value_tones={'5 200':'wood','10 300':'double','5 265':'wood','8 280':'ding','10 290':'double','9 300':'crown'}


def install_value_tones(folder):
    """Use the browser preview assets verbatim. Missing assets keep built-in alerts."""
    import tempfile
    audio_dir=Path(folder).resolve(strict=True)/'音效'
    if audio_dir.resolve()!=audio_dir:raise ValueError('Unsafe audio folder')
    for tone in value_tones.values():
        filename=f'atlas-{tone}-v1.mp3'
        source=Path(__file__).resolve().parents[2]/'public'/filename
        if not source.is_file():continue
        audio_dir.mkdir(exist_ok=True)
        target=audio_dir/filename
        if target.resolve()!=target:raise ValueError('Unsafe sound path')
        if target.exists():continue
        with tempfile.NamedTemporaryFile(dir=audio_dir,delete=False) as temp:
            temp.write(source.read_bytes())
        Path(temp.name).replace(target)


def sound_for(name,folder,market,unique,tier):
    voice=voice_names.get(name)
    if voice and (folder/'音效'/(voice+'.mp3')).is_file():
        return 'CustomAlertSound "音效\\'+voice+'.mp3" '+str(voice_volumes.get(name,165))
    if market and unique:
        return 'PlayAlertSound '+{'6':'5 280','2':'4 205','1':'3 110'}[tier]
    if market and (name.startswith('Omen of ') or 'Essence of ' in name or name.endswith(' Rune') or name.startswith('Soul Core of ')):
        return 'PlayAlertSound '+{'6':'9 275','2':'8 200','1':'7 105'}[tier]
    return None


def render_block(block,folder,market,overrides,premium_only):
    if not block.startswith('Show') or continue_line.search(block):return block
    matches=list(base_line.finditer(block))
    if len(matches)!=1:return block
    match=matches[0]
    names=re.findall(r'"([^"]+)"',match[1])
    alert=re.search(r'(?m)^[ \t]*PlayAlertSound(?:Positional)?[ \t]+(\d+)\b',block)
    unique=bool(re.search(r'(?m)^[ \t]*Rarity Unique\b',block))
    groups={}
    for name in names:
        sound=sound_for(name,folder,market and alert is not None and alert[1] in ('1','2','6'),unique,alert[1] if alert else None) if alert or name in voice_volumes else None
        band=re.search(r'(?m)^    PlayAlertSound (9 300|10 (?:300|290)|8 280|6 300|6 290|3 280|5 (?:200|265)|4 (?:170|230)|2 (?:145|95|195|130)|1 (?:80|55|110|70))$',block) if market else None
        if band:
            reserved=band[1] in ('6 300','8 280','10 290','10 300','9 300')
            if not sound or not sound.startswith('CustomAlertSound') or 'StackSize' in block or (reserved and name not in ('Divine Orb','Mirror of Kalandra')):
                sound='PlayAlertSound '+band[1]
            if band[1]=='6 300':sound='PlayAlertSound 6 300'
            tone=value_tones.get(band[1])
            if tone and (reserved or 'StackSize' in block or name not in voice_names) and not (name=='Mirror of Kalandra' and 'StackSize' not in block):
                filename=f'atlas-{tone}-v1.mp3'
                if (folder/'音效'/filename).is_file():
                    sound=f'CustomAlertSound "音效\\{filename}" '+band[1].split()[1]
        elif market and alert and name in premium_only:
            sound='PlayAlertSound 6 300'
        # A saved single-item voice must not mask a promoted stack or
        # cause an ordinary charm to announce its unique counterpart.
        charm_base=not unique and (name.endswith(' Charm') or (market and 'Rarity Normal\n' in block and 'ItemLevel ' in block))
        premium_stack=band and 'StackSize' in block and band[1] in ('6 300','8 280','10 290','10 300','9 300')
        if name in overrides and not charm_base and not premium_stack:
            sound_id,volume=overrides[name]
            if not re.fullmatch('[a-f0-9]{64}',sound_id) or type(volume)!=int or not 1<=volume<=300:
                raise ValueError('Unsafe audio override')
            sound=f'CustomAlertSound "音效\\Atlas_{sound_id}.mp3" {volume}'
        groups.setdefault(sound,[]).append(name)
    if not any(groups):return block
    parts=[]
    for sound,items in groups.items():
        updated=block[:match.start(1)]+' '.join('"'+name+'"' for name in items)+block[match.end(1):]
        if sound:
            updated=audio_line.sub('',updated)
            pos=base_line.search(updated).end()
            updated=updated[:pos]+'\n    '+sound+'\n    DisableDropSound True'+updated[pos:]
        parts.append(updated)
    return '\n'.join(parts)


def apply_sounds(text,folder,overrides=None,premium_only=None):
    result=[]
    market=text.startswith('# Atlas PoE2 economy highlights')
    for block in block_start.split(text.replace('\r\n','\n')):
        result.append(render_block(block,Path(folder),market,overrides or {},premium_only or set()))
        if '# Original PoE2 base copy follows' in block:market=False
    return ''.join(result)


def check_sounds(text,folder):
    counts={}
    for block in block_start.split(text.replace('\r\n','\n')):
        sounds=re.findall(r'(?m)^[ \t]*CustomAlertSound "([^"]+)" (\d+)$',block)
        if not sounds:continue
        directives=audio_line.findall(block)
        if len(sounds)!=1 or len(directives)!=2 or not any(line.strip()=='DisableDropSound True' for line in directives) or continue_line.search(block):
            raise ValueError('Overlapping alert directives')
        name,volume=sounds[0]
        if int(volume)>300 or not (Path(folder)/name).is_file():raise ValueError('Invalid sound reference')
        counts[name]=counts.get(name,0)+1
    return counts

def prepare_audio(folder,settings,site_fetch):
    import base64
    import hashlib
    audio_dir=Path(folder).resolve(strict=True)/'音效'
    if audio_dir.resolve()!=audio_dir:raise ValueError('Unsafe audio folder')
    audio_dir.mkdir(exist_ok=True)
    overrides={}
    for name,item in settings['items'].items():
        sound_id,volume=item['id'],item['volume']
        if not re.fullmatch('[a-f0-9]{64}',sound_id) or type(volume)!=int or not 1<=volume<=300:
            raise ValueError('Unsafe sound')
        path=audio_dir/('Atlas_'+sound_id+'.mp3')
        if path.resolve()!=path:raise ValueError('Unsafe sound path')
        if not path.exists():
            data=base64.b64decode(site_fetch('audio-clip',{'id':sound_id})['data'],validate=True)
            if len(data)>524288 or hashlib.sha256(data).hexdigest()!=sound_id:raise ValueError('Invalid audio download')
            import tempfile
            with tempfile.NamedTemporaryFile(dir=audio_dir,delete=False) as temp_file:
                temp_file.write(data)
            Path(temp_file.name).replace(path)
        if hashlib.sha256(path.read_bytes()).hexdigest()!=sound_id:raise ValueError('Audio file edited')
        overrides[name]=(sound_id,volume)
    return overrides
