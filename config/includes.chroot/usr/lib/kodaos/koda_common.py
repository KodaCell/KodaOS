"""Funzioni condivise delle app KodaOS (tema, autenticazione, utilità)."""
import ctypes
import ctypes.util
import json
import os
import subprocess

import gi

gi.require_version('Gio', '2.0')
from gi.repository import Gio, GLib

IS_LIVE = any(os.path.exists(p) for p in ('/run/live/medium', '/lib/live/mount/medium'))
LOGO = '/usr/share/pixmaps/kodaos-logo.png'
STATE_DIR = os.path.expanduser('~/.config/kodaos')
SETUP_FILE = os.path.join(STATE_DIR, 'setup.json')

WALLPAPERS = {
    'dark': '/usr/share/backgrounds/kodaos/kodaos-dark.jpg',
    'light': '/usr/share/backgrounds/kodaos/kodaos-light.jpg',
}
LOCK_WALLPAPER = '/usr/share/backgrounds/kodaos/kodaos-lock.jpg'

THEMES = {
    'dark': {
        'gtk': 'WhiteSur-Dark',
        'icons': 'WhiteSur-dark',
        'shell': 'WhiteSur-Dark',
        'wallpaper': WALLPAPERS['dark'],
        'scheme': 'prefer-dark',
        'dock': '#0b0d18',
    },
    'light': {
        'gtk': 'WhiteSur-Light',
        'icons': 'WhiteSur-light',
        'shell': 'WhiteSur-Light',
        'wallpaper': WALLPAPERS['light'],
        'scheme': 'prefer-light',
        'dock': '#f7f9ff',
    },
}

ACCENTS = ['blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'slate']

DOCK = 'org.gnome.shell.extensions.dash-to-dock'

LAYOUTS = {
    'dock-bottom': {'position': 'BOTTOM', 'extend': False, 'fixed': True,
                    'autohide': False, 'intellihide': False, 'icon': 44.0},
    'dock-left': {'position': 'LEFT', 'extend': True, 'fixed': True,
                  'autohide': False, 'intellihide': False, 'icon': 40.0},
    'dock-right': {'position': 'RIGHT', 'extend': True, 'fixed': True,
                   'autohide': False, 'intellihide': False, 'icon': 40.0},
    'dock-compact': {'position': 'BOTTOM', 'extend': False, 'fixed': True,
                     'autohide': False, 'intellihide': False, 'icon': 32.0},
    'dock-autohide': {'position': 'BOTTOM', 'extend': False, 'fixed': False,
                      'autohide': True, 'intellihide': True, 'icon': 40.0},
}

ANIMATION_PROFILES = {
    'koda': {'animations': True, 'dock_time': 0.25, 'slow': 1.0},
    'fedora': {'animations': True, 'dock_time': 0.18, 'slow': 0.9},
    'fast': {'animations': True, 'dock_time': 0.12, 'slow': 0.7},
    'off': {'animations': False, 'dock_time': 0.0, 'slow': 1.0},
}



def settings(schema):
    """Gio.Settings che non va in crash se lo schema non è installato."""
    try:
        source = Gio.SettingsSchemaSource.get_default()
        if source is None:
            return None
        schema_id, _sep, sub = schema.partition('/')
        found = source.lookup(schema_id, True)
        if found is None:
            return None
        path = None
        if sub:
            path = '/%s/%s/' % (schema_id.replace('.', '/'), sub)
        return Gio.Settings.new_full(found, None, path)
    except Exception:
        return None


def _set(schema, key, value):
    s = settings(schema)
    if s is None:
        return
    try:
        if not s.props.settings_schema.has_key(key):
            return
        s.set_value(key, value)
    except Exception:
        pass


def _choice(schema, key, default):
    s = settings(schema)
    if s is None:
        return default
    try:
        return s.get_string(key) or default
    except Exception:
        return default


def _wallpaper_file(key):
    if key in WALLPAPERS:
        return WALLPAPERS[key]
    path = os.path.join('/usr/share/backgrounds/kodaos', 'kodaos-%s.jpg' % key)
    return path if os.path.exists(path) else None


def _wallpaper_path(kind, mode, lock=False):
    """Sceglie lo sfondo in base alle preferenze separate desktop/blocco."""
    key = 'lock-wallpaper' if lock else 'desktop-wallpaper'
    default = 'brand' if lock else 'auto'
    choice = _choice('org.gnome.shell.extensions.koda-widgets', key, default)
    if choice.startswith('custom:'):
        custom = choice.split(':', 1)[1].strip()
        if custom and os.path.exists(custom):
            return custom
        return LOCK_WALLPAPER if lock else WALLPAPERS[mode]
    if choice == 'auto':
        return WALLPAPERS[mode]
    if lock and choice == 'brand':
        return LOCK_WALLPAPER
    path = _wallpaper_file(choice)
    return path or WALLPAPERS[mode]


def apply_layout(key=None):
    """Applica uno dei 5 preset di barra e dock (dash-to-dock)."""
    prefs = settings('org.gnome.shell.extensions.koda-widgets')
    if key is None and prefs is not None:
        try:
            key = prefs.get_string('dock-layout')
        except Exception:
            key = None
    preset = LAYOUTS.get(key, LAYOUTS['dock-bottom'])
    _set(DOCK, 'dock-position', GLib.Variant('s', preset['position']))
    _set(DOCK, 'extend-height', GLib.Variant('b', preset['extend']))
    _set(DOCK, 'dock-fixed', GLib.Variant('b', preset['fixed']))
    _set(DOCK, 'autohide', GLib.Variant('b', preset['autohide']))
    _set(DOCK, 'intellihide', GLib.Variant('b', preset['intellihide']))
    _set(DOCK, 'icon-size', GLib.Variant('d', preset['icon']))
    _set(DOCK, 'dash-max-icon-size', GLib.Variant('i', int(preset['icon']) + 4))
    return preset


def apply_animations(profile=None):
    """Applica un profilo animazioni (shell + dock)."""
    prefs = settings('org.gnome.shell.extensions.koda-widgets')
    if profile is None and prefs is not None:
        try:
            profile = prefs.get_string('animation-profile')
        except Exception:
            profile = None
    values = ANIMATION_PROFILES.get(profile, ANIMATION_PROFILES['koda'])
    _set('org.gnome.desktop.interface', 'enable-animations',
         GLib.Variant('b', values['animations']))
    _set(DOCK, 'animation-time', GLib.Variant('d', values['dock_time']))
    _set(DOCK, 'animate-show-apps', GLib.Variant('b', values['animations']))
    return values


def apply_theme(mode, accent=None):
    """Applica il tema a TUTTO il sistema: shell, GTK, icone, dock, sfondi."""
    mode = 'light' if mode == 'light' else 'dark'
    t = THEMES[mode]
    iface = settings('org.gnome.desktop.interface')
    if iface is not None:
        iface.set_string('color-scheme', t['scheme'])
        iface.set_string('gtk-theme', t['gtk'])
        iface.set_string('icon-theme', t['icons'])
        if accent in ACCENTS:
            iface.set_string('accent-color', accent)
    _set('org.gnome.desktop.wm.preferences', 'theme',
         GLib.Variant('s', t['gtk']))
    desktop_wall = _wallpaper_path('desktop', mode)
    _set('org.gnome.desktop.background', 'picture-uri',
         GLib.Variant('s', 'file://' + desktop_wall))
    _set('org.gnome.desktop.background', 'picture-uri-dark',
         GLib.Variant('s', 'file://' + desktop_wall))
    _set('org.gnome.desktop.background', 'primary-color', GLib.Variant('s',
         '#050712' if mode == 'dark' else '#eef2fb'))
    lock_wall = _wallpaper_path('lock', mode, lock=True)
    _set('org.gnome.desktop.screensaver', 'picture-uri',
         GLib.Variant('s', 'file://' + lock_wall))
    _set('org.gnome.shell.extensions.user-theme', 'name', GLib.Variant('s', t['shell']))
    _set('org.gnome.shell.extensions.dash-to-dock', 'background-color',
         GLib.Variant('s', t['dock']))
    _set('org.gnome.shell.extensions.dash-to-dock', 'background-opacity',
         GLib.Variant('d', 0.74 if mode == 'dark' else 0.94))
    _set('org.gnome.shell.extensions.dash-to-dock', 'custom-background-color',
         GLib.Variant('b', True))
    _set('org.gnome.shell.extensions.dash-to-dock', 'transparency-mode',
         GLib.Variant('s', 'FIXED'))
    blur = settings('org.gnome.shell.extensions.blur-my-shell/panel')
    if blur is not None:
        try:
            blur.set_double('brightness', 0.55 if mode == 'dark' else 1.0)
        except Exception:
            pass

    # prompt del terminale e sfondo OOBE
    try:
        subprocess.run(['gsettings', 'set', 'org.gnome.desktop.interface',
                        'color-scheme', t['scheme']],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass
    try:
        from gi.repository import Gtk
        gtk_settings = Gtk.Settings.get_default()
        if gtk_settings is not None:
            gtk_settings.set_property('gtk-application-prefer-dark-theme', mode == 'dark')
    except Exception:
        pass
    return t


def current_theme():
    iface = settings('org.gnome.desktop.interface')
    if iface is not None and iface.get_string('color-scheme') == 'prefer-light':
        return 'light'
    return 'dark'


def is_dark():
    return current_theme() == 'dark'


def user_name():
    return GLib.get_user_name()


ACCOUNT_STATE = '/run/kodaos/account-passwords'


def account_has_password(username=None):
    """True se l'utente ha una password; False se l'account non ne ha.

    Lo stato è scritto da kodaos-account-state (root). Se il file manca
    consideriamo l'account protetto, così il ripristino resta bloccato.
    """
    username = username or user_name()
    try:
        with open(ACCOUNT_STATE, 'r', encoding='utf-8') as fh:
            for line in fh:
                parts = line.split()
                if len(parts) == 2 and parts[0] == username:
                    return parts[1] != 'none'
    except Exception:
        pass
    return True


def full_name():
    try:
        import pwd
        entry = pwd.getpwuid(os.getuid())
        gecos = (entry.pw_gecos or '').split(',')[0].strip()
        return gecos or entry.pw_name
    except Exception:
        return user_name()


def load_setup():
    try:
        with open(SETUP_FILE, 'r', encoding='utf-8') as fh:
            return json.load(fh)
    except Exception:
        return {}


def run(argv, timeout=30, env=None):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, env=env)
    except Exception:
        return None


def spawn(command):
    try:
        subprocess.Popen(command, shell=isinstance(command, str),
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass


# --------------------------------------------------------------- PAM
_PAM_PROMPT_ECHO_OFF = 1
_PAM_PROMPT_ECHO_ON = 2
_PAM_ERROR_MSG = 3
_PAM_TEXT_INFO = 4

_current_password = ''
_keepalive = []


class _PamMessage(ctypes.Structure):
    _fields_ = [('msg_style', ctypes.c_int), ('msg', ctypes.c_char_p)]


class _PamResponse(ctypes.Structure):
    _fields_ = [('resp', ctypes.c_char_p), ('resp_retcode', ctypes.c_int)]


_PamConversation = ctypes.CFUNCTYPE(
    ctypes.c_int, ctypes.c_int,
    ctypes.POINTER(ctypes.POINTER(_PamMessage)),
    ctypes.POINTER(ctypes.POINTER(_PamResponse)),
    ctypes.c_void_p)


def _conversation(count, messages, responses, _data):
    libc = ctypes.CDLL(None)
    libc.strdup.restype = ctypes.c_void_p
    response_array = (_PamResponse * count)()
    for i in range(count):
        style = messages[i].contents.msg_style
        if style in (_PAM_PROMPT_ECHO_OFF, _PAM_PROMPT_ECHO_ON):
            raw = _current_password.encode('utf-8')
            response_array[i].resp = ctypes.cast(libc.strdup(raw), ctypes.c_char_p)
        else:
            response_array[i].resp = None
        response_array[i].resp_retcode = 0
    responses[0] = ctypes.cast(response_array, ctypes.POINTER(_PamResponse))
    _keepalive.append(response_array)
    return 0


_CONV_CALLBACK = _PamConversation(_conversation)


def check_password(password, username=None, service='kodaos-auth'):
    """Verifica la password dell'utente con PAM (funziona anche con sudo NOPASSWD)."""
    global _current_password
    if not password:
        return False
    username = username or GLib.get_user_name()
    try:
        lib = ctypes.CDLL(ctypes.util.find_library('pam') or 'libpam.so.0')
    except Exception:
        return False
    lib.pam_start.argtypes = [ctypes.c_char_p, ctypes.c_char_p,
                              ctypes.POINTER(_PamConversation),
                              ctypes.POINTER(ctypes.c_void_p)]
    lib.pam_start.restype = ctypes.c_int
    lib.pam_authenticate.argtypes = [ctypes.c_void_p, ctypes.c_int]
    lib.pam_authenticate.restype = ctypes.c_int
    lib.pam_end.argtypes = [ctypes.c_void_p, ctypes.c_int]
    lib.pam_end.restype = ctypes.c_int

    for svc in (service, 'login'):
        _current_password = password
        handle = ctypes.c_void_p()
        status = lib.pam_start(svc.encode(), username.encode(),
                               ctypes.byref(_CONV_CALLBACK), ctypes.byref(handle))
        if status != 0:
            continue
        try:
            return lib.pam_authenticate(handle, 0) == 0
        finally:
            lib.pam_end(handle, status)
            _current_password = ''
    _current_password = ''
    return False


def set_password(password, current=None):
    """Imposta la password dell'utente corrente usando sudo (live o password nota)."""
    if not password:
        return False
    data = '%s:%s\n' % (user_name(), password)
    try:
        ready = subprocess.run(['sudo', '-n', 'true'],
                               stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL).returncode == 0
        if not ready and current:
            # Autentica sudo una volta; il prompt non deve finire nello stdin di chpasswd.
            check = subprocess.run(['sudo', '-S', '-k', '-p', '', '-v'],
                                   input=current + '\n', text=True,
                                   capture_output=True, timeout=20)
            ready = check.returncode == 0
        if not ready:
            return False
        result = subprocess.run(['sudo', '-n', 'chpasswd'], input=data,
                                text=True, capture_output=True, timeout=20)
        if result.returncode == 0:
            subprocess.run(['sudo', '-n', '/usr/local/sbin/kodaos-account-state'],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=20)
        return result.returncode == 0
    except Exception:
        return False
