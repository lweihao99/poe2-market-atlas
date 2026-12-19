"""Loopback-only UI. No external origins, background install, or account tokens."""
import argparse
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import threading
from analyze import analyze_build,fetch_json,workspace_path,script_path

csrf_token = secrets.token_urlsafe(32)
analysis_lock = threading.Lock()
build_paths = {}
session_defaults = {}
server_origin = 'http://127.0.0.1:8788'

class LocalHandler(BaseHTTPRequestHandler):
    def send_data(self,status_code,body_data,content_type='application/json'):
        if content_type=='application/json':
            body_data = json.dumps(body_data,ensure_ascii=False).encode('utf-8')
        elif isinstance(body_data,str):
            body_data = body_data.encode('utf-8')
        self.send_response(status_code)
        self.send_header('Content-Type',content_type+'; charset=utf-8')
        self.send_header('Content-Length',str(len(body_data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers()
        self.wfile.write(body_data)

    def allowed_request(self):
        return self.headers.get('Host')=='127.0.0.1:8788' and self.headers.get('Origin',server_origin)==server_origin and (self.headers.get('Sec-Fetch-Site','none')!='cross-site' or (self.command=='GET' and self.path=='/' and self.headers.get('Sec-Fetch-Mode')=='navigate'))

    def do_GET(self):
        if not self.allowed_request():
            return self.send_data(403,{'error':'仅允许本机页面访问'})
        if self.path=='/info':
            try:
                return self.send_data(200,{'builds':[{'id':build_id,'name':build_path.stem} for build_id,build_path in build_paths.items()],'leagues':fetch_json('leagues'),'defaults':session_defaults})
            except Exception as error:
                return self.send_data(502,{'error':str(error)})
        file_routes={'/':(script_path/'local.html','text/html'),'/local.js':(script_path/'local.js','text/javascript'),'/advisor.js':(workspace_path/'public/advisor.js','text/javascript'),'/style.css':(workspace_path/'public/style.css','text/css')}
        if self.path not in file_routes:
            return self.send_data(404,{'error':'Not found'})
        file_path,content_type=file_routes[self.path]
        self.send_data(200,file_path.read_text(encoding='utf-8').replace('__CSRF_TOKEN__',csrf_token),content_type)

    def do_POST(self):
        if not self.allowed_request() or self.headers.get('Origin')!=server_origin or not secrets.compare_digest(self.headers.get('X-CSRF-Token',''),csrf_token):
            return self.send_data(403,{'error':'本机会话验证失败，请刷新页面'})
        if self.path!='/analyze':
            return self.send_data(404,{'error':'Not found'})
        try:
            content_length=int(self.headers.get('Content-Length','0'))
            if not 0<content_length<=6_000_000:
                return self.send_data(413,{'error':'输入过大'})
            request_data=json.loads(self.rfile.read(content_length))
        except (ValueError,TypeError):
            return self.send_data(400,{'error':'请求格式无效'})
        if not analysis_lock.acquire(blocking=False):
            return self.send_data(409,{'error':'已有计算正在运行'})
        try:
            build_text=request_data.get('code','').strip()
            build_name='粘贴的 BD'
            if not build_text:
                build_path=build_paths.get(request_data.get('build_id'))
                if not build_path:
                    raise ValueError('请选择本地 BD 或粘贴分享码')
                build_text=build_path.read_text(encoding='utf-8')
                build_name=build_path.stem
            report_data=analyze_build(build_text,build_name,request_data['league'],request_data['budget'],manual_candidates=request_data.get('manual_candidates',[]),auto_market=request_data.get('auto_market',True),references=request_data.get('references',[]),locked_slots=request_data.get('locked_slots',[]),required_lines=request_data.get('required_lines',[]))
            self.send_data(200,report_data)
        except Exception as error:
            self.send_data(400,{'error':str(error)})
        finally:
            analysis_lock.release()

    def log_message(self,*message_args):
        pass

if __name__=='__main__':
    argument_parser=argparse.ArgumentParser()
    argument_parser.add_argument('--session-file')
    argument_parser.add_argument('--builds-dir',default=str(Path.home()/'Documents/Path of Building (PoE2)/Builds'))
    arguments=argument_parser.parse_args()
    build_paths={str(build_index):build_path for build_index,build_path in enumerate(sorted(Path(arguments.builds_dir).rglob('*.xml')))}
    if arguments.session_file:
        session_data=json.loads(Path(arguments.session_file).read_text(encoding='utf-8'))
        build_paths['current']=Path(session_data['current_build']).resolve()
        session_defaults={'league':session_data.get('league',''),'peer_url':session_data.get('reference_url',''),'build_id':'current','peer_code':Path(session_data['reference_build']).read_text(encoding='utf-8'),'peer_name':session_data.get('reference_name','用户指定的参考玩家')}
    print(server_origin,flush=True)
    ThreadingHTTPServer(('127.0.0.1',8788),LocalHandler).serve_forever()
