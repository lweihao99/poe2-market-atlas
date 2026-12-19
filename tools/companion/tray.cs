using System;
using System.IO;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;
class Companion {
 static string root=@"__ROOT__", python=@"__PYTHON__", site="https://atlas.example.invalid/";
 static string state=Path.Combine(root,".local-pob"), runner=Path.Combine(state,"runner");
 static string stop=Path.Combine(state,"stop-overlay");
 static string link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup),"Atlas Companion.lnk");
 static NotifyIcon tray;
 static Process overlay;
 static bool playing, paused;
 static DateTime next_check=DateTime.MinValue;
 static Process launch(string script,string args){
  return Process.Start(new ProcessStartInfo(python,"\""+Path.Combine(root,"tools","pob",script)+"\" "+args){UseShellExecute=false,WorkingDirectory=root,CreateNoWindow=true});
 }
 static bool in_game(){
  foreach(string name in new[]{"PathOfExileSteam","PathOfExile","PathOfExile_x64","PathOfExile_x64Steam","PathOfExile2","PathOfExile2Steam","PathOfExileEGS"})
   foreach(Process proc in Process.GetProcessesByName(name))using(proc)
    if(proc.MainWindowTitle.Contains("Path of Exile 2"))return true;
  return false;
 }
 static void stop_overlay(){
  if(overlay!=null && !overlay.HasExited)File.WriteAllText(stop,"");
 }
 static void tick(){
  try{
   if(!File.Exists(link)){Application.Exit();return;}
   bool game=in_game();
   if(!game){stop_overlay();paused=false;}
   if(game && !paused && (overlay==null || overlay.HasExited)){
    if(playing && overlay!=null)paused=true;
    else{
     File.Delete(stop);
     if(overlay!=null)overlay.Dispose();
     overlay=launch("atlas_overlay.py","--managed");
    }
   }
   playing=game;
   tray.Text="Atlas Companion · "+(!game?"等待游戏":paused?"浮窗已暂停":"游戏运行中 · Alt+Q");
   if(DateTime.Now>=next_check){
    next_check=DateTime.Now.AddMinutes(2);
    try{
     using(var file=File.Open(Path.Combine(runner,"runner.lock"),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.ReadWrite)){
      file.Lock(0,1);file.Unlock(0,1);
     }
     launch("runner.py","").Dispose();
    }catch(IOException){}
   }
  }catch(Exception err){tray.Text="Atlas Companion · "+err.GetType().Name;}
 }
 static Dictionary<string,object> read_json(string path){
  return new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(path));
 }
 static void status(){
  string info=tray.Text+"\n";
  try{
   var data=read_json(Path.Combine(state,"overlay-status.json"));
   if(data.ContainsKey("quote_time") && data["quote_time"]!=null){
    DateTime updated=new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc).AddSeconds(Convert.ToDouble(data["quote_time"])).ToLocalTime();
    info+="行情   "+data["league"]+" · "+data["categories"]+" 类\n最近获取   "+updated.ToString("MM-dd HH:mm")+(DateTime.Now-updated>TimeSpan.FromHours(2)?" · 已过期":"")+"\n";
   }
   if(playing && !paused)info+="浮窗状态   "+data["stage"]+"\n";
  }catch{info+="行情等待同步\n";}
  try{
   var cfg=read_json(Path.Combine(runner,"filter-sync.json"));
   string dir=(string)cfg["target_directory"];
   foreach(string line in File.ReadLines(Path.Combine(dir,"poe2_production_Config.ini"))){
    if(!line.StartsWith("item_filter="))continue;
    string name=Path.GetFileName(line.Substring(12));
    string path=Path.Combine(dir,name);
    info+="\n游戏配置   "+name+"\n文件更新   "+(File.Exists(path)?File.GetLastWriteTime(path).ToString("MM-dd HH:mm"):"文件不存在")+"\n";
    break;
   }
   var last=read_json(Path.Combine(runner,"filter-last-success.json"));
   info+="过滤器   "+last["league"]+" · "+last["status"];
  }catch{info+="过滤器状态暂不可用";}
  MessageBox.Show(info+"\n\nAlt+Q 扫描 · Ctrl+Alt+Q 关闭浮窗","Atlas Companion");
 }
 static void install(){
  if(!File.Exists(python)||!File.Exists(Path.Combine(runner,"credentials.dpapi"))||!Directory.Exists(Path.Combine(state,"overlay-libs"))||!File.Exists(Path.Combine(root,"tools","pob","atlas_overlay.py")))throw new Exception("需要本机已配对的 Atlas 助手及识别组件。");
  string exe=Path.Combine(state,"AtlasCompanion.exe");
  if(!File.Exists(exe)||File.GetLastWriteTimeUtc(exe)!=File.GetLastWriteTimeUtc(Application.ExecutablePath))
   File.Copy(Application.ExecutablePath,exe,true);
  dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
  dynamic shortcut=shell.CreateShortcut(link);
  shortcut.TargetPath=exe;
  shortcut.Arguments="/tray";
  shortcut.WorkingDirectory=root;
  shortcut.Save();
  Process.Start(exe,"/tray");
 }
 [STAThread] static void Main(string[] args){
  try{
   if(args.Length>0 && args[0]=="/remove"){
    File.Delete(link);
    for(int i=0;i<20;i++){
     try{File.Delete(Path.Combine(state,"AtlasCompanion.exe"));return;}
     catch(IOException){System.Threading.Thread.Sleep(300);}
     catch(UnauthorizedAccessException){System.Threading.Thread.Sleep(300);}
    }
    throw new Exception("已取消自启动，请退出托盘程序后重试卸载。");
   }
   if(args.Length==0){install();return;}
   bool first;
   using(var guard=new System.Threading.Mutex(true,"Local\\AtlasCompanionTray",out first)){
    if(!first)return;
    Application.EnableVisualStyles();
    tray=new NotifyIcon{Icon=SystemIcons.Information,Visible=true,Text="Atlas Companion"};
    var menu=new ContextMenuStrip();
    menu.Items.Add("查看行情与过滤器状态",null,delegate{status();});
    menu.Items.Add("打开私人行情站",null,delegate{Process.Start(site);});
    menu.Items.Add("设置过滤器和音效",null,delegate{Process.Start(site+"#filter");});
    menu.Items.Add("刷新行情 / 恢复浮窗",null,delegate{
     File.WriteAllText(Path.Combine(state,"refresh-overlay"),"");
     if(paused){playing=false;paused=false;}tick();
    });
    menu.Items.Add("退出 Companion",null,delegate{Application.Exit();});
    tray.ContextMenuStrip=menu;
    tray.DoubleClick+=delegate{status();};
    var timer=new Timer{Interval=3000};
    timer.Tick+=delegate{tick();};
    timer.Start();tick();
    try{Application.Run();}finally{stop_overlay();tray.Dispose();}
   }
  }catch(Exception err){MessageBox.Show(err.Message,"Atlas Companion");}
 }
}
