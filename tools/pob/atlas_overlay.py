"""Atlas Overlay: manual Alt+Q/F7 screenshot or Ctrl+C/F6 item text, processed locally."""
import ctypes
import re
from ctypes import wintypes
import sys
import time
import json
import queue
import threading
import tkinter as tk
from pathlib import Path
from overlay_effects import effect_reader
from overlay_prices import cache_path,workspace_path,refresh_quotes,identify,base_rows,base_price,nearby_base,level_pattern,prepare_index,reference_price,diamond_reference
sys.path.insert(0,str(workspace_path/'.local-pob/overlay-libs'))
from PIL import ImageGrab
from rapidocr_onnxruntime import RapidOCR

user=ctypes.windll.user32
user.SetProcessDPIAware()
state_dir=workspace_path/'.local-pob'
status_path=state_dir/'overlay-status.json'
user.GetForegroundWindow.restype=wintypes.HWND
user.GetAncestor.restype=wintypes.HWND
ctypes.windll.kernel32.OpenProcess.restype=wintypes.HANDLE

def game_rect():
    hwnd=user.GetForegroundWindow()
    if not hwnd:return
    pid=wintypes.DWORD()
    user.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
    handle=ctypes.windll.kernel32.OpenProcess(0x1000,False,pid)
    if not handle:return
    try:
        path=ctypes.create_unicode_buffer(2048)
        size=wintypes.DWORD(len(path))
        if not ctypes.windll.kernel32.QueryFullProcessImageNameW(wintypes.HANDLE(handle),0,path,ctypes.byref(size)):return
        if Path(path.value).stem.lower() not in ('pathofexile','pathofexile_x64','pathofexilesteam','pathofexile_x64steam','pathofexile2','pathofexile2steam'):return
        title=ctypes.create_unicode_buffer(256)
        user.GetWindowTextW(hwnd,title,256)
        if 'Path of Exile 2' not in title.value:return
    finally:
        ctypes.windll.kernel32.CloseHandle(wintypes.HANDLE(handle))
    rect=wintypes.RECT()
    point=wintypes.POINT()
    if not user.GetClientRect(hwnd,ctypes.byref(rect)) or not user.ClientToScreen(hwnd,ctypes.byref(point)):return
    if rect.right>0 and rect.bottom>0:return point.x,point.y,point.x+rect.right,point.y+rect.bottom

class StashCopy:
    # Observe a physical copy shortcut without consuming it. Never poll text.
    def __init__(self):
        self.down=False
        self.sequence=None
        self.deadline=0
        self.anchor=None

    def step(self,now,down,sequence,position):
        if self.sequence is not None and down and not self.down:
            self.anchor=position
            self.deadline=now+0.55
        self.down=down
        changed=sequence!=self.sequence
        self.sequence=sequence
        if self.anchor is not None:
            if now>=self.deadline:
                self.anchor=None
                return 'timeout'
            if changed:
                self.anchor=None
                return 'copy'


item_marker=re.compile(r'(?im)^[ \t\ufeff]*(?:Item Class|Rarity|物品类别|物品類別|物品种类|物品種類|稀有度|稀有性)\s*[:：]')

def refresh_ticks(cache):
    # Each tick is 10 seconds. Recover missing markets without manual refresh.
    incomplete=cache.get('coverage',0)<cache.get('expected',0) or not cache.get('base_count') or cache.get('retained')
    return 30 if incomplete else 360

def parse_copy(text,cache,details=None):
    from overlay_prices import clean,exact_rows,possible_bases,uncut_title,gem_title,gem_rarities,gem_key
    if len(text)>32000 or not item_marker.search(text):return None,'format','未识别游戏物品文本'
    text=text.replace('\r','').replace('\ufeff','').replace('：',':')
    # The game sometimes inserts a requirement warning above the actual name.
    text=re.sub(r'(?im)^[ \t]*You cannot use this item\. Its stats will be ignored\.?[ \t]*\n(?:[ \t]*-{4,}[ \t]*\n)?','',text)
    header=re.split(r'(?m)^\s*-{4,}\s*$',text,1)[0]
    rarity=re.search(r'(?im)^\s*(?:Rarity|稀有度|稀有性):[ \t]*(.*)$',header)
    rarity=rarity[1].strip().lower() if rarity else ''
    rarity={'普通':'normal','一般':'normal','普通物品':'normal','通常':'normal','魔法':'magic','稀有':'rare','传奇':'unique','傳奇':'unique'}.get(rarity,rarity)
    corrupt=rarity=='unique' and re.search(r'(?im)^\s*(?:Corrupted|已腐化|已污染|已汙染|被腐化)\s*$',text)
    names=[]
    for line in header.splitlines():
        line=line.strip()
        if not line or item_marker.match(line):continue
        if re.match(r'(?i)^(?:Stack Size|Level|Item Level|Quality|Requirements|Note|堆叠数量|等级)\s*:',line):continue
        line=re.sub(r'\[([^|\]]+)\|([^\]]+)\]',r'\2',line)
        line=re.sub(r'(?i)^(?:Unidentified|Superior)\s+','',line)
        names.append(line)
    if not names:return None,'name','未读到物品名称 · 请重新复制'
    level=re.search(r'(?im)^\s*(?:Level|等级|等級)\s*:\s*(\d+)',text)
    base=names[1] if len(names)>1 else 'Level '+level[1] if level else ''
    name=names[0]
    if details is not None:
        details.update(name=name[:96],base=base[:80],rarity=rarity[:24],corrupt=bool(corrupt))
    if rarity in ('rare','magic') and not any('tablet' in part.lower() or '石板' in part or '碑牌' in part or '碑版' in part for part in names):
        if details is not None:details.clear()
        return None,'ignored',''
    if not cache or time.time()-cache.get('time',time.time())>7200:return None,'stale','行情过期或未就绪 · 请刷新'
    prepare_index(cache)
    support_class=re.search(r'(?im)^\s*(?:Item Class|物品类别|物品類別|物品种类|物品種類):\s*(?:Support Gems?|辅助宝石|輔助寶石|Lineage Support Gems?|血统辅助宝石|族裔輔助寶石)\s*$',header)
    uncut=uncut_title(cache,name,base)
    if uncut is not None:
        if not uncut:return None,'variant',name[:32]+' · 请确认未切割宝石等级'
        if details is not None:details.update(rarity='uncut')
        found=identify(uncut,cache,exact=True)
        if found:return found,'matched',''
        age=time.time()-cache.get('fetched',{}).get('UncutGems',time.time())
        if age>7200:return None,'stale','未切割宝石报价已过期'
        return None,'missing',uncut+' · 暂无该等级报价'
    if rarity in gem_rarities or support_class:
        if support_class and not rarity and details is not None:details['rarity']='gem'
        if gem_key(name) in cache['_gems']['ambiguous']:
            return None,'missing',name[:42]+' · 辅助宝石名称有歧义，请核对英文名'
        title=gem_title(cache,name)
        if title:
            found=identify(name,cache,exact=True,gem_only=True)
            if found:return found,'matched',''
            if title in cache['_gems']['market']:
                return None,'stale',title+' · 血脉宝石行情已过期'
            if title in cache['_gems']['tagged']:
                if 'LineageSupportGems' not in cache.get('fetched',{}):
                    return None,'partial',title+' · 血脉宝石行情尚未加载'
                return None,'missing',title+' · 当前赛季暂无血脉宝石报价'
            return None,'missing',title+' · 当前行情未收录该辅助宝石'
        if support_class:return None,'missing',name[:42]+' · 未匹配到辅助宝石名称'
    if corrupt and not base:
        if name=='Diamond':
            comparison=diamond_reference(cache)
            if comparison:return None,'corrupt','Diamond · '+comparison+' · 请鉴定'
        possible={row[0] for entries in cache.get('corrupted',{}).values() for row in entries
                  if clean(row[1])==clean(name) and time.time()-cache.get('fetched',{}).get(row[5],0)<=7200}
        hint=f'同底材有 {len(possible)} 种报价' if possible else '缺少名称或底材'
        return None,'corrupt',f'{name[:24]} · {hint} · 请鉴定后复制完整名称'
    variant=''
    if rarity=='中' and any('碑牌' in part or '石板' in part for part in names):rarity='normal'
    if rarity in ('normal','magic','rare'):
        tablet_names=[title for title in cache['_tablets'] if any(re.search(r'(?i)\b'+re.escape(title)+r'\b',part) or any(row[0]==title for row in cache['rows'].get(clean(part),[])) for part in names)]
        if not tablet_names and rarity=='magic':
            tablet_names={title for alias,title in cache.get('_tablet_aliases',{}).items() if alias in clean(names[-1])}
            tablet_names=list(tablet_names)
        if len(tablet_names)==1:
            name=tablet_names[0]
            base=name
            variant=rarity
        elif rarity in ('rare','magic'):
            if details is not None:details.clear()
            return None,'ignored',''
    if rarity in ('normal','中') and not variant:
        plain=clean(re.sub(r'(?i)^(?:Superior|Exceptional|卓越|精良的|優質的|优质的)\s*','',name))
        if plain in cache.get('_base_choices',{}):
            return None,'variant',name[:28]+' · 中文底材重名，需英文名称才能区分'
    if rarity=='中' and len(names)==1 and base_rows(cache,re.sub(r'^卓越\s+','',name)):
        rarity='normal'
    if rarity=='normal' and not variant:
        rows=base_rows(cache,name)
        exceptional=False
        if not rows:
            stripped=re.sub(r'(?i)^(?:Exceptional|卓越)\s+','',name)
            if stripped!=name:
                rows=base_rows(cache,stripped)
                exceptional=bool(rows)
        if rows:
            if re.search(r'(?im)^\s*(?:Corrupted|Mirrored|已腐化|已污染|已複製|已复制)\s*$',text):
                return None,'variant','腐化或镜像底材 · 暂无对应报价'
            item_level=level_pattern.search(text)
            if not item_level:return None,'variant','未读取物等 · 请展开物品详情'
            number=int(item_level[1])
            if not 1<=number<=100:return None,'variant','物等无效，请重新复制'
            if details is not None:details['base']=f'iLv {number}'
            found=base_price(rows,number,cache)
            if found and exceptional:
                return (found[0]+' · 不含卓越溢价',False,found[2]),'reference',''
            if found:return found,'matched',''
            hint=nearby_base(rows,number,cache)
            return None,'variant',f'{name[:30]} · iLv {number} 暂无可靠底材报价'+(' · '+hint if hint else '')
    stack=re.search(r'(?im)^\s*(?:Stack Size|堆叠数量|堆疊數量|堆疊大小|堆叠大小)\s*:[ \t]*([^\n]*)',text)
    qty=1
    uncertain=False
    if stack:
        count=re.split(r'[/／]',stack[1])[0].strip()
        if re.fullmatch(r'(?:\d{1,9}|\d{1,3}(?:[,\u00a0\u202f ]\d{3})+)',count):
            qty=int(re.sub(r'\D','',count))
        else:uncertain=True
        if qty<=0 or qty>999999999:qty=1;uncertain=True
    entries=exact_rows(cache,clean(name),base,bool(corrupt))
    if not entries and clean(name) in cache.get('_ambiguous_names',{}):
        return None,'variant',name[:30]+' · 译名重复，请核对完整底材和腐化状态'
    if entries and len(entries[0])>5 and time.time()-cache.get('fetched',{}).get(entries[0][5],time.time())>7200:
        return None,'stale','该分类报价已过期 · 请刷新行情'
    if rarity=='unique' and not base and entries and any(row[1] for row in entries):
        return None,'base',name[:35]+' · 缺少底材，无法核对传奇版本'
    if rarity=='unique' and base and entries and not any(clean(row[1]) in possible_bases(cache,base) for row in entries):
        return None,'base',name[:35]+' · 该底材无报价'
    found=identify(f'{qty}x {name}',cache,base,exact=True,variant=variant,corrupt=bool(corrupt))
    if corrupt and not found:return None,'corrupt',name[:28]+' · 暂无同底材腐化报价'
    if not found and variant:return None,'variant',name+' · 该稀有度无报价'
    if found:
        if uncertain:found=('单价 '+found[0]+' · 数量未识别',*found[1:])
        return found,'matched',''
    if rarity in ('currency','通货','通貨','normal','') and not entries:
        reference=reference_price(name,cache)
        if reference:return reference,'reference',''
    if cache.get('coverage',0)<cache.get('expected',0):return None,'partial',name[:42]+' · 行情分类未完整加载'
    if clean(name) in ('inscribedultimatum','djinnbarya'):
        return None,'missing',name+' · 暂无对应试炼等级报价'
    if clean(name)=='lavishwombgift':
        return None,'missing',name+' · 当前行情源未收录'
    return None,'missing',name[:42]+' · 当前赛季未匹配该物品或版本'

def copied_price(text,cache):
    return parse_copy(text,cache)[0]

def base_tooltip(lines,cache):
    hits=[]
    titles=[(line,base_rows(cache,line[4])) for line in lines]
    titles=[(line,rows) for line,rows in titles if rows]
    for (left,top,right,bottom,text),rows in titles:
        center=(left+right)/2
        nearby=[line for line in lines if 0<=line[1]-bottom<=490 and abs((line[0]+line[2])/2-center)<235]
        levels=set()
        for x,y,x2,y2,part in nearby:
            match=level_pattern.fullmatch(part.strip())
            if not match and re.fullmatch(r'(?i)(?:item\s*level|ilvl|物品等[级級]|物等)\s*[:：]?',part.strip()):
                for nx,ny,nx2,ny2,value in nearby:
                    if 0<=nx-x2<90 and abs(ny-y)<10 and value.strip().isdigit():
                        match=level_pattern.fullmatch('ilvl '+value.strip())
                        if match:levels.add(int(match[1]))
            if match:levels.add(int(match[1]))
        if len(levels)!=1:continue
        # A second centered title directly above the base is a named item.
        if any(0<=top-y2<25 and abs((x+x2)/2-center)<38 and len(label)>2 for x,y,x2,y2,label in lines):continue
        if any(other[1]>top and other[1]-bottom<490 and abs((other[0]+other[2])/2-center)<235 for other,_ in titles):continue
        if any(re.fullmatch(r'(?i)Corrupted|Mirrored|已腐化|已污染|已复制|已複製',line[4].strip()) for line in nearby):continue
        number=levels.pop()
        found=base_price(rows,number,cache)
        if not found:found=('此物等暂无可靠报价 '+nearby_base(rows,number,cache),False,f"{rows[0]['name']} · iLv {number}")
        hits.append((left,top,right,bottom,*found,True))
    return hits

def locate(engine,image,origin,cache):
    result,_=engine(image,use_cls=False)
    lines=[]
    for box,text,score in result or []:
        if score<0.60:continue
        xs,ys=zip(*box)
        lines.append((origin[0]+min(xs),origin[1]+min(ys),origin[0]+max(xs),origin[1]+max(ys),text))
    hits=base_tooltip(lines,cache)
    for left,top,right,bottom,text in lines:
        nearby=sorted((y-bottom,label) for x,y,x2,y2,label in lines if -3<=y-bottom<=45 and abs(x+x2-left-right)<110)
        below=nearby[0][1] if nearby else ''
        found=identify(text,cache,below)
        if not found and below and not text[:1].isdigit() and not identify(below,cache):
            found=identify(text+' '+below,cache)
            if found:
                bottom=max(y2 for x,y,x2,y2,label in lines if label==below and -3<=y-bottom<=45 and abs(x+x2-left-right)<110)
        if not found:
            for x,y,x2,y2,part in lines:
                if 0<=x-right<28 and abs(y+y2-top-bottom)<14:
                    found=identify(text+' '+part,cache)
                    if found:
                        right=x2
                        break
        if found:
            for x,y,x2,y2,part in lines:
                if not (0<=y-bottom<=105 and abs(x+x2-left-right)<360):continue
                stack=re.search(r'(?i)(?:stack\s*size|堆疊數量|堆疊大小|堆叠数量|堆叠大小)\s*[:：]?\s*(\d+)\s*[/／]\s*(\d+)',part)
                if stack and 0<int(stack[1])<=int(stack[2]):
                    found=identify(stack[1]+'x '+text,cache,below) or found
                    break
            tooltip=any(0<=y-bottom<=120 and abs(x+x2-left-right)<430 and re.search(r'(?i)stack\s*size|堆疊數量|堆疊大小|堆叠数量|堆叠大小',part) for x,y,x2,y2,part in lines)
            hits.append((left,top,right,bottom,*found,tooltip))
    return hits

def distance(hit,x,y):
    left,top,right,bottom=hit[:4]
    return max(0,left-x,x-right)**2+max(0,top-y,y-bottom)**2

class Overlay:
    def __init__(self):
        self.root=tk.Tk()
        self.root.withdraw()
        self.tag=tk.Toplevel(self.root)
        self.tag.withdraw()
        self.tag.overrideredirect(True)
        self.tag.attributes('-topmost',True)
        self.card=tk.Frame(self.tag,bg='#08131e',highlightthickness=1)
        self.card.pack()
        self.label=tk.Label(self.card,font=('Microsoft YaHei UI',11,'bold'),bg='#08131e',padx=12,pady=5,anchor='w',justify='left')
        self.label.pack(fill='x')
        self.effect_title=tk.Label(self.card,bg='#132131',fg='#b2cced',anchor='w',justify='left',padx=12,pady=4)
        self.effect_text=tk.Label(self.card,bg='#0d1927',fg='#edf4ff',anchor='w',justify='left',padx=12,pady=8)
        self.roll_text=tk.Label(self.card,bg='#102b2c',fg='#9af1d6',anchor='w',justify='left',padx=12,pady=8)
        self.effects=effect_reader()
        self.effect_font=11
        self.tag.update_idletasks()
        self.hwnd=user.GetAncestor(self.tag.winfo_id(),2)
        user.SetWindowLongW(self.hwnd,-20,user.GetWindowLongW(self.hwnd,-20)|0x080800A0)
        user.SetLayeredWindowAttributes(self.hwnd,0,241,2)
        self.tag.geometry("+30000+30000")
        self.tag.deiconify()
        self.tag.update_idletasks()
        self.hide()
        self.events=queue.Queue()
        self.cache=None
        self.cache_stamp=0
        self.registered=False
        self.engine=None
        self.hits=[]
        self.until=0
        self.greeted=False
        self.batch=False
        self.batch_key=False
        self.copy_key=False
        self.started=0
        self.copy_counts={}
        self.stash=StashCopy()
        self.stash_position=None
        self.discard_scan=False
        self.batch_notice=0
        self.busy=False
        self.rect=None
        self.current=None
        self.status('starting')
        threading.Thread(target=self.prepare,daemon=True).start()
        self.keys=queue.Queue()
        threading.Thread(target=self.hotkeys,daemon=True).start()
        self.poll()
        self.root.mainloop()

    def hotkeys(self):
        msg=wintypes.MSG()
        active=False
        while True:
            if active!=bool(self.rect):
                active=bool(self.rect)
                self.registered=bool(active and user.RegisterHotKey(None,2101,0x4001,81) and user.RegisterHotKey(None,2102,0x4005,81))
                user.UnregisterHotKey(None,2104)
                self.copy_key=bool(active and user.RegisterHotKey(None,2104,0x4000,0x75))
                user.UnregisterHotKey(None,2103)
                self.batch_key=bool(active and user.RegisterHotKey(None,2103,0x4000,0x76))
                if not self.registered:
                    user.UnregisterHotKey(None,2101)
                    user.UnregisterHotKey(None,2102)
                self.events.put(('armed' if self.registered else 'hotkey_busy' if active else 'waiting',None))
            while user.PeekMessageW(ctypes.byref(msg),None,0x0312,0x0312,1):
                if self.registered or self.batch_key or self.copy_key:self.keys.put(msg.wParam)
            time.sleep(.012 if active else .1)

    def status(self,stage):
        status_path.write_text(json.dumps(dict(stage=stage,copy_counts=self.copy_counts,copy_key=self.copy_key,elapsed_ms=round((time.monotonic()-self.started)*1000) if self.started and stage in ('matched','no_match','scan_error') else None,batch_key=self.batch_key,hotkey=self.registered,league=(self.cache or {}).get('league'),quote_time=(self.cache or {}).get('time'),categories=(self.cache or {}).get('coverage'),base_count=(self.cache or {}).get('base_count',0),updated=time.time())),encoding='utf8')

    def prepare(self):
        try:
            try:
                stamp=cache_path.stat().st_mtime_ns
                cached=json.loads(cache_path.read_bytes())
                prepare_index(cached)
                self.cache=cached
                self.cache_stamp=stamp
            except (OSError,ValueError,KeyError,TypeError):pass
            engine=RapidOCR(max_side_len=1920,det_limit_type='max',det_limit_side_len=1536,intra_op_num_threads=3,inter_op_num_threads=1)
            # Warm the detector and recognizer before the first hotkey.
            try:
                from PIL import Image,ImageDraw
                preview=Image.new('RGB',(720,380))
                ImageDraw.Draw(preview).text((280,160),'Chaos Orb',fill='white',font_size=28)
                engine(preview,use_cls=False)
            except Exception:pass
            self.engine=engine
            self.events.put(('ready',None))
        except Exception:
            self.engine=None
            self.events.put(('ocr_error',None))
        while True:
            try:
                fresh=refresh_quotes()
                prepare_index(fresh)
                self.cache=fresh
                self.events.put(('ready' if self.engine else 'ocr_error',None))
                for tick in range(refresh_ticks(self.cache)):
                    time.sleep(10)
                    marker=state_dir/'refresh-overlay'
                    if marker.exists():
                        marker.unlink(missing_ok=True)
                        break
                    sync_file=state_dir/'runner/filter-last-success.json'
                    if tick%6==5 and sync_file.exists() and sync_file.stat().st_mtime>self.cache['time']:break
            except Exception:
                self.events.put(('price_error',None))
                time.sleep(180)

    def hide(self):
        user.SetLayeredWindowAttributes(self.hwnd,0,0,2)
        self.current=None

    def show(self,text,x,y,high=False,panel=None):
        signature=(text,x,y,high,panel)
        if self.current==signature:return
        self.current=signature
        color='#ffce69' if high else '#76eed1'
        l,t,r,b=self.rect
        wrap=max(120,min(r-l-44,510 if panel else 720))
        self.card.config(highlightbackground=color)
        self.label.config(text=text,fg=color,wraplength=wrap)
        self.effect_title.pack_forget()
        self.effect_text.pack_forget()
        self.roll_text.pack_forget()
        if panel:
            font_size=max(10,min(13,self.effect_font))
            self.effect_title.config(text=panel[0],wraplength=wrap,font=('Microsoft YaHei UI',max(9,font_size-1),'bold'))
            self.effect_text.config(text=panel[1],wraplength=wrap,font=('Microsoft YaHei UI',font_size))
            self.effect_title.pack(fill='x')
            self.effect_text.pack(fill='x')
            if len(panel)>2:
                self.roll_text.config(text=panel[2],wraplength=wrap,font=('Microsoft YaHei UI',font_size,'bold'))
                self.roll_text.pack(fill='x')
        user.SetLayeredWindowAttributes(self.hwnd,0,0,2)
        self.tag.update_idletasks()
        w,h=self.card.winfo_reqwidth(),self.card.winfo_reqheight()
        if x+w>r:
            if x-w-48>=l:x=x-w-48
            else:x=r-w-8;y-=h+48
        if panel and y+h>b and y-h-48>=t:y-=h+48
        x=int(max(l,x))
        y=int(max(t,min(y,b-h)))
        self.tag.geometry(f'{w}x{h}+{x}+{y}')
        self.tag.update_idletasks()
        user.SetWindowPos(self.hwnd,-1,x,y,w,h,0x0050)
        user.SetLayeredWindowAttributes(self.hwnd,0,241,2)

    def scan(self,rect,x,y):
        try:
            left,top,right,bottom=rect
            area=rect if self.batch else (max(left,x-820),max(top,y-590),min(right,x+820),min(bottom,y+590))
            if game_rect()!=rect:raise RuntimeError()
            image=ImageGrab.grab(bbox=area,all_screens=True)
            self.events.put(('captured',rect))
            quotes=self.cache
            if self.batch:
                hits=locate(self.engine,image,area,quotes)
            else:
                focus=(max(left,x-360),max(top,y-205),min(right,x+360),min(bottom,y+175))
                crop=image.crop((focus[0]-area[0],focus[1]-area[1],focus[2]-area[0],focus[3]-area[1]))
                last=getattr(self,'last_focus',None)
                if last and last[0] is quotes and time.monotonic()-last[1]<2 and last[2]==focus and last[3]==crop:
                    hits=last[4]
                else:
                    hits=locate(self.engine,crop,focus,quotes)
                    if hits:self.last_focus=(quotes,time.monotonic(),focus,crop,hits)
                if not hits or (not any(hit[7] for hit in hits) and min(distance(hit,x,y) for hit in hits)>16**2):
                    hits=locate(self.engine,image,area,quotes) or hits
            self.events.put(('hits',(rect,x,y,hits)))
        except Exception:self.events.put(('scan_error',None))

    def poll(self):
        if '--managed' in sys.argv and (state_dir/'stop-overlay').exists():
            self.status('closed');self.root.destroy();return
        rect=game_rect()
        pos=wintypes.POINT()
        user.GetCursorPos(ctypes.byref(pos))
        now=time.monotonic()
        if rect!=self.rect:
            self.hits=[];self.until=0;self.hide()
            self.rect=rect
            self.stash=StashCopy()
            self.stash_position=None
            self.discard_scan=self.busy
        if rect:
            down=bool(user.GetAsyncKeyState(0x11)&0x8000 and user.GetAsyncKeyState(0x43)&0x8000)
            previous_anchor=self.stash.anchor
            if down and not self.stash.down:
                self.stash_position=None
                self.hits=[]
                self.hide()
                self.discard_scan=self.busy
            anchor=previous_anchor or (pos.x,pos.y)
            action=self.stash.step(now,down,user.GetClipboardSequenceNumber(),(pos.x,pos.y))
            if action=='copy' and game_rect()==rect and max(abs(pos.x-anchor[0]),abs(pos.y-anchor[1]))<=32:
                self.keys.put(2105)
                self.stash_position=anchor
            elif action=='timeout' and not self.busy:
                self.hits=[]
                self.show('未复制到物品 · 悬停后按 Ctrl+C 或 Alt+Q',pos.x+18,pos.y+24)
                self.until=now+2
            if self.stash_position and max(abs(pos.x-self.stash_position[0]),abs(pos.y-self.stash_position[1]))>32:
                self.stash_position=None
                self.hide()
        while not self.keys.empty():
            key=self.keys.get()
            if key==2102:
                self.status('closed');self.root.destroy();return
            if key not in (2101,2103,2104,2105) or not rect or (self.busy and key!=2105) or not (rect[0]<=pos.x<rect[2] and rect[1]<=pos.y<rect[3]):continue
            if key!=2105:self.stash_position=None
            self.discard_scan=self.busy
            self.started=now
            self.batch=key==2103
            self.hide();self.hits=[];self.until=now+3
            from companion import read_data,settings_path
            options=read_data(settings_path)
            self.seconds=options.get('seconds',7)
            self.effect_font=options.get('font',11)
            self.label.config(font=('Microsoft YaHei UI',self.effect_font,'bold'))
            try:
                stamp=cache_path.stat().st_mtime_ns
                if stamp!=self.cache_stamp:
                    fresh=read_data(cache_path)
                    if fresh.get('time',0)>(self.cache or {}).get('time',0):self.cache=fresh
                    if fresh:self.cache_stamp=stamp
            except OSError:pass
            if key not in (2104,2105) and (not self.engine or not self.cache or time.time()-self.cache['time']>7200):
                self.show('行情或识别器未就绪，请稍后重试',pos.x+20,pos.y);continue
            if key in (2104,2105):
                if game_rect()!=rect:continue
                details={}
                try:
                    item_text=self.root.clipboard_get()
                    found,reason,message=parse_copy(item_text,self.cache,details)
                except (tk.TclError,ValueError):
                    found,reason,message=None,'read_error','读取失败 · 请按 F6 重试'
                if reason=='ignored' or (key==2105 and reason=='format'):continue
                if details and reason!='reference':
                    from companion import record_lookup
                    try:record_lookup(details,reason,(self.cache or {}).get('league','未知'))
                    except (OSError,ValueError,TypeError):self.status('history_error')
                self.copy_counts[reason]=self.copy_counts.get(reason,0)+1
                mode=options.get('effects','brief')
                duration=max(self.seconds,10 if key==2104 or mode=='full' else 6)
                panel=self.effects.for_copy(details,item_text if details else '',found,mode,key==2104,now,duration,self.cache)
                if found:
                    self.show(found[2]+'   ·   '+found[0],pos.x+24,pos.y+28,found[1],panel)
                else:self.show(message,pos.x+20,pos.y+25,False,panel)
                if found or panel:self.until=now+(duration if panel else self.seconds)
                self.status('matched' if found else 'no_match')
                continue
            self.status('scanning')
            self.busy=True
            threading.Thread(target=self.scan,args=(rect,pos.x,pos.y),daemon=True).start()
        while not self.events.empty():
            kind,data=self.events.get()
            if kind=='captured':
                if not self.discard_scan and rect and data==rect:
                    self.show('Atlas  ·  正在识别物品…',pos.x+24,pos.y+20)
                    self.until=now+8
                continue
            if kind not in ('hits','scan_error'):
                if rect and kind in ('armed','hotkey_busy') and not self.greeted and not self.busy:
                    self.greeted=True
                    message='Atlas  ·  仓库 Ctrl+C 查价  /  Alt + Q 单件  /  F7 整屏' if self.batch_key else 'Atlas  ·  F7 被占用，请按 Alt + Q 查价'
                    self.show(message,rect[0]+32,rect[1]+96)
                    self.until=now+4
                self.status(kind);continue
            self.busy=False
            if self.discard_scan:
                self.discard_scan=False
                continue
            if not rect:continue
            self.hide()
            if not data:
                self.status('scan_error')
                self.show('识别失败 · 请保持游戏在前台重试',pos.x+20,pos.y)
                self.until=now+3;continue
            if data[0]!=rect or not data[3]:
                self.status('no_match')
                self.show('未匹配 · 展开物品等级再按 Alt+Q，或用 Ctrl+C 查价',pos.x+20,pos.y)
                self.until=now+3;continue
            _,x,y,self.hits=data
            self.status('matched')
            self.anchor=(x,y)
            self.pinned_until=now+1.5 if not self.batch else 0
            self.until=now+(90 if self.batch else self.seconds)
            self.batch_notice=now+3 if self.batch else 0
        if now>=self.until:
            if self.current:self.hide()
            self.hits=[]
        elif self.hits and rect:
            cursor_x,cursor_y=(self.anchor if now<self.pinned_until else (pos.x,pos.y))
            hit=min(self.hits,key=lambda entry:distance(entry,cursor_x,cursor_y))
            anchored=not self.batch and abs(cursor_x-self.anchor[0])+abs(cursor_y-self.anchor[1])<32
            threshold=16 if anchored else 8
            if anchored and distance(hit,cursor_x,cursor_y)>threshold**2:
                tips=[entry for entry in self.hits if entry[7] and distance(entry,cursor_x,cursor_y)<590**2]
                if len(tips)==1:
                    hit=tips[0]
                    threshold=590
                elif len(self.hits)==1:
                    threshold=55
            if distance(hit,cursor_x,cursor_y)<=threshold**2:
                self.batch_notice=0
                separator=' · ' if hit[4].startswith('此物等') else '   ≈ '
                self.show(('快照 · ' if self.batch else '')+hit[6]+separator+hit[4],hit[2]+10,hit[1]-5,hit[5])
            elif now<self.batch_notice:
                self.show(f'已匹配 {len(self.hits)} 处 · 移到名称查看 · 画面变化按 F7 刷新',rect[0]+32,rect[1]+96)
            elif anchored:
                self.show('移到名称上查价 · 仓库请按 Ctrl+C',pos.x+20,pos.y)
            elif self.current:self.hide()
        self.root.after(12 if rect else 350,self.poll)

if __name__=='__main__':
    import msvcrt
    with (state_dir/'overlay.lock').open('a+b') as lock:
        try:msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:sys.exit(0)
        Overlay()
