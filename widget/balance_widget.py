import base64, ctypes, ctypes.wintypes as wintypes, json, os, queue, threading, time, tkinter as tk
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / 'config'
SESSION = CONFIG / 'session.dpapi.json'
CACHE = CONFIG / 'balance-cache.json'
POSITION = CONFIG / 'widget-position.json'
HOST, PORT, INTERVAL = '127.0.0.1', 17321, 30
SESSION_LOCK = threading.RLock()

class SessionExpiredError(RuntimeError):
    pass

class BLOB(ctypes.Structure):
    _fields_ = [('cbData', wintypes.DWORD), ('pbData', ctypes.POINTER(ctypes.c_byte))]
crypt32 = ctypes.windll.crypt32
kernel32 = ctypes.windll.kernel32
user32 = ctypes.windll.user32

user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT]
user32.SetWindowPos.restype = wintypes.BOOL
user32.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.SendMessageW.restype = ctypes.c_ssize_t

GWL_EXSTYLE = -20
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_DLGMODALFRAME = 0x00000001
SWP_NOMOVE = 0x0002
SWP_NOSIZE = 0x0001
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
SWP_FRAMECHANGED = 0x0020
WM_SETICON = 0x0080
ICON_SMALL, ICON_BIG = 0, 1

def hide_taskbar_icon(root):
    root.update_idletasks()
    hwnd = root.winfo_id()
    get_style = user32.GetWindowLongPtrW
    set_style = user32.SetWindowLongPtrW
    style = get_style(hwnd, GWL_EXSTYLE)
    set_style(hwnd, GWL_EXSTYLE, (style | WS_EX_TOOLWINDOW | WS_EX_DLGMODALFRAME) & ~WS_EX_APPWINDOW)
    user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED)
    user32.SendMessageW(hwnd, WM_SETICON, ICON_SMALL, 0)
    user32.SendMessageW(hwnd, WM_SETICON, ICON_BIG, 0)
    root.update_idletasks()


def read_position():
    try:
        value = json.loads(POSITION.read_text())
        return int(value['x']), int(value['y'])
    except Exception:
        return None

def save_position(x, y):
    CONFIG.mkdir(exist_ok=True)
    tmp = POSITION.with_suffix('.tmp')
    tmp.write_text(json.dumps({'x': int(x), 'y': int(y)}), encoding='utf-8')
    os.replace(tmp, POSITION)

def default_position(root):
    root.geometry('+100+100')

def write_cache(balance, updated):
    CONFIG.mkdir(exist_ok=True)
    tmp = CACHE.with_suffix('.tmp')
    tmp.write_text(json.dumps({'balance': balance, 'updated': updated}), encoding='utf-8')
    os.replace(tmp, CACHE)

def protect(value):
    raw = value.encode(); buf = ctypes.create_string_buffer(raw)
    inp, out = BLOB(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte))), BLOB()
    if not crypt32.CryptProtectData(ctypes.byref(inp), None, None, None, None, 0, ctypes.byref(out)): raise OSError('DPAPI protect failed')
    try: return base64.b64encode(ctypes.string_at(out.pbData, out.cbData)).decode()
    finally: kernel32.LocalFree(out.pbData)

def unprotect(value):
    raw = base64.b64decode(value); buf = ctypes.create_string_buffer(raw)
    inp, out = BLOB(len(raw), ctypes.cast(buf, ctypes.POINTER(ctypes.c_byte))), BLOB()
    if not crypt32.CryptUnprotectData(ctypes.byref(inp), None, None, None, None, 0, ctypes.byref(out)): raise OSError('DPAPI unprotect failed')
    try: return ctypes.string_at(out.pbData, out.cbData).decode()
    finally: kernel32.LocalFree(out.pbData)

def normalize_expiry(value):
    if value is None or value == '':
        return None
    try:
        number = float(value)
        if number > 100000000000:
            number /= 1000
        return number
    except (TypeError, ValueError):
        return None

def token_expiry(access):
    try:
        payload = access.split('.')[1]
        payload += '=' * (-len(payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(payload.encode()).decode())
        return normalize_expiry(data.get('exp'))
    except Exception:
        return None

def read_session():
    try:
        x = json.loads(SESSION.read_text())
        access, refresh = unprotect(x['access']), unprotect(x['refresh'])
        return {'access': access, 'refresh': refresh, 'expires_at': normalize_expiry(x.get('expires_at')) or token_expiry(access), 'source': x.get('source', 'unknown')}
    except Exception:
        access = os.getenv('CODEX_BALANCE_ACCESS_TOKEN', '')
        refresh = os.getenv('CODEX_BALANCE_REFRESH_TOKEN', '')
        return {'access': access, 'refresh': refresh, 'expires_at': token_expiry(access), 'source': 'environment'}

def tokens():
    session = read_session()
    return session['access'], session['refresh']

def save(access, refresh, expires_at=None, source='refresh'):
    if not access or not refresh: return
    with SESSION_LOCK:
        CONFIG.mkdir(exist_ok=True)
        tmp = SESSION.with_suffix('.tmp')
        payload = {'access': protect(access), 'refresh': protect(refresh), 'expires_at': normalize_expiry(expires_at) or token_expiry(access), 'source': source, 'updated_at': time.time()}
        tmp.write_text(json.dumps(payload), encoding='utf-8')
        os.replace(tmp, SESSION)

def save_browser_session(access, refresh, expires_at=None):
    if not access or not refresh:
        return False
    incoming_expiry = normalize_expiry(expires_at) or token_expiry(access)
    with SESSION_LOCK:
        current = read_session()
        if current['access'] == access and current['refresh'] == refresh:
            return False
        if current['access'] and current['refresh'] and current.get('source') == 'refresh':
            if not incoming_expiry or not current.get('expires_at') or incoming_expiry <= current['expires_at']:
                return False
        elif current['access'] and current['refresh'] and current.get('expires_at') and current['expires_at'] > time.time():
            if not incoming_expiry or incoming_expiry <= current['expires_at']:
                return False
        save(access, refresh, incoming_expiry, source='browser')
        return True

def api(path, method='GET', body=None, access=None):
    base = os.getenv('CODEX_BALANCE_BASE_URL', 'https://apiclaude.cc').rstrip('/')
    headers = {'Accept': 'application/json'}
    if access: headers['Authorization'] = 'Bearer ' + access
    data = None
    if body is not None: headers['Content-Type'] = 'application/json'; data = json.dumps(body).encode()
    try:
        with urlopen(Request(base + path, headers=headers, method=method, data=data), timeout=15) as r: return json.loads(r.read())
    except HTTPError as e:
        e.close()
        if e.code in (401, 403):
            raise SessionExpiredError(f'HTTP {e.code}')
        raise RuntimeError(f'HTTP {e.code}')

def get_balance(access):
    data = api('/api/v1/auth/me', access=access)
    code = str(data.get('code', '')).upper()
    message = str(data.get('message', '')).lower()
    if code in {'INVALID_TOKEN', 'TOKEN_EXPIRED', 'UNAUTHORIZED', '401', '403'} or any(word in message for word in ('token expired', 'invalid token', 'unauthorized')):
        raise SessionExpiredError('access token expired')
    if data.get('code') != 0: raise RuntimeError('balance unavailable')
    value = data.get('data', {}).get('balance')
    if not isinstance(value, (int, float)): raise RuntimeError('balance field missing')
    return float(value)

def refresh(refresh_token):
    data = api('/api/v1/auth/refresh', 'POST', {'refresh_token': refresh_token, 'retry_id': str(time.time_ns())})
    item = data.get('data', {})
    if data.get('code') != 0 or not item.get('access_token') or not item.get('refresh_token'): raise SessionExpiredError('refresh token expired or revoked')
    expiry = item.get('expires_at') or item.get('access_token_expires_at')
    if not expiry and item.get('expires_in'):
        expiry = time.time() + float(item['expires_in'])
    return item['access_token'], item['refresh_token'], normalize_expiry(expiry) or token_expiry(item['access_token'])

class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        origin = self.headers.get('Origin', '')
        return origin.startswith('chrome-extension://')
    def do_OPTIONS(self):
        if not self.allowed(): self.send_error(403); return
        self.send_response(204); self.send_header('Access-Control-Allow-Origin', self.headers.get('Origin')); self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS'); self.send_header('Access-Control-Allow-Headers','Content-Type'); self.end_headers()
    def do_POST(self):
        if self.path != '/tokens': self.send_error(404); return
        if not self.allowed(): self.send_error(403); return
        try:
            n = int(self.headers.get('Content-Length', 0))
            if n <= 0 or n > 32768: raise ValueError('invalid request size')
            x = json.loads(self.rfile.read(n))
            accepted = save_browser_session(x.get('access_token',''), x.get('refresh_token',''), x.get('token_expires_at'))
            origin = self.headers.get('Origin')
            self.send_response(200); self.send_header('Access-Control-Allow-Origin', origin); self.send_header('Content-Type', 'application/json'); self.end_headers()
            self.wfile.write(json.dumps({'ok': True, 'accepted': accepted}).encode())
        except Exception: self.send_error(400)
    def log_message(self, *args): pass

class Widget:
    def __init__(self):
        session = read_session(); self.access, self.refresh_token = session['access'], session['refresh']; self.last_balance = None; self.last_updated = None
        try:
            cached = json.loads(CACHE.read_text())
            self.last_balance, self.last_updated = cached.get('balance'), cached.get('updated')
        except Exception: pass
        self.drag_state = None
        self.last_position = None
        self.update_lock = threading.Lock()
        self.events = queue.Queue(); self.root = tk.Tk(); self.root.overrideredirect(True); self.root.geometry('190x62'); self.root.resizable(False, False); self.root.attributes('-topmost', True); self.root.configure(bg='#172334')
        self.label = tk.Label(self.root, text='Balance loading...', fg='white', bg='#172334', font=('Segoe UI', 12, 'bold')); self.label.pack(expand=True, fill='both'); self.root.after(100, self.update); self.root.after(100, self.drain_events); self.root.after(INTERVAL*1000, self.tick)
        self.root.after(150, self.place_initial)
        self.root.bind('<ButtonPress-1>', self.begin_drag)
        self.root.bind('<B1-Motion>', self.drag)
        self.root.bind('<ButtonRelease-1>', self.end_drag)
        self.root.bind('<Button-3>', self.show_menu)
        self.menu = tk.Menu(self.root, tearoff=False)
        self.menu.add_command(label='Refresh', command=self.update)
        self.menu.add_command(label='Reset position', command=self.reset_position)
        self.menu.add_separator()
        self.menu.add_command(label='Exit', command=self.root.destroy)
    def update(self):
        def run():
            if not self.update_lock.acquire(blocking=False):
                return
            try:
                session = read_session()
                if session['access'] and session['refresh'] and (session['access'] != self.access or session['refresh'] != self.refresh_token):
                    self.access, self.refresh_token = session['access'], session['refresh']
                if not self.access or not self.refresh_token: raise RuntimeError('no session')
                try: value = get_balance(self.access)
                except SessionExpiredError:
                    new_access, new_refresh, expires_at = refresh(self.refresh_token)
                    save(new_access, new_refresh, expires_at, source='refresh')
                    self.access, self.refresh_token = new_access, new_refresh
                    value = get_balance(new_access)
                stamp = time.strftime('%H:%M:%S'); self.last_balance, self.last_updated = value, stamp; write_cache(value, stamp); self.events.put(('ok', f'${value:,.4f}\nUpdated {stamp}', ''))
            except Exception as error:
                status = 'Login required' if str(error) == 'no session' else ('Session expired' if 'token' in str(error).lower() else 'Offline')
                if self.last_balance is not None:
                    self.events.put(('error', f'${self.last_balance:,.4f}\n{status} {self.last_updated or ""}', str(error)[:240]))
                else:
                    self.events.put(('error', f'--\n{status}', str(error)[:240]))
            finally:
                self.update_lock.release()
        threading.Thread(target=run, daemon=True).start()
    def drain_events(self):
        try:
            while True:
                kind, text, detail = self.events.get_nowait()
                self.label.config(text=text, fg='#51dcaf' if kind == 'ok' else '#ff8b8b')
                if detail:
                    (CONFIG / 'widget-error.log').write_text(time.strftime('%Y-%m-%d %H:%M:%S ') + detail, encoding='utf-8')
        except queue.Empty: pass
        self.root.after(100, self.drain_events)
    def tick(self): self.update(); self.root.after(INTERVAL*1000, self.tick)
    def begin_drag(self, event):
        self.drag_state = (event.x_root, event.y_root, self.root.winfo_x(), self.root.winfo_y())

    def drag(self, event):
        if not self.drag_state:
            return
        start_x, start_y, window_x, window_y = self.drag_state
        x = window_x + event.x_root - start_x
        y = window_y + event.y_root - start_y
        self.root.geometry(f'+{x}+{y}')
        self.last_position = (x, y)

    def end_drag(self, _event):
        self.drag_state = None
        if self.last_position:
            save_position(*self.last_position)

    def place_initial(self):
        position = read_position()
        if position:
            x, y = position
            self.root.geometry(f'+{x}+{y}')
            self.last_position = (x, y)
        else:
            default_position(self.root)
            self.root.update_idletasks()
            save_position(self.root.winfo_x(), self.root.winfo_y())
            self.last_position = (self.root.winfo_x(), self.root.winfo_y())
        hide_taskbar_icon(self.root)

    def reset_position(self):
        default_position(self.root)
        self.root.update_idletasks()
        save_position(self.root.winfo_x(), self.root.winfo_y())
        self.last_position = (self.root.winfo_x(), self.root.winfo_y())
    def show_menu(self, event):
        self.menu.tk_popup(event.x_root, event.y_root)
    def run(self): self.root.mainloop()

def main():
    CONFIG.mkdir(exist_ok=True)
    mutex = kernel32.CreateMutexW(None, False, 'Local\\CodexBalanceWidget')
    if not mutex or kernel32.GetLastError() == 183:
        return
    try: server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError: return
    threading.Thread(target=server.serve_forever, daemon=True).start(); Widget().run(); server.shutdown()

if __name__ == '__main__': main()
