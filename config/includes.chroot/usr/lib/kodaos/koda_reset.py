"""Ripristino KodaOS condiviso tra l'app Ripristina e le Impostazioni."""
import os
import shutil
import subprocess
import tarfile
import tempfile
import time

STATE_DIR = os.path.expanduser('~/.config/kodaos')

PERSONAL_DIRS = ('DESKTOP', 'DOCUMENTS', 'DOWNLOAD', 'MUSIC',
                 'PICTURES', 'VIDEOS', 'PUBLICSHARE', 'TEMPLATES')


def perform_backup(destination_dir=None):
    """Crea KodaOS-Backup-<data>.tar.gz con impostazioni e file personali.

    Ritorna il percorso dell'archivio creato; solleva un'eccezione in caso
    di errore grave (disco pieno, destinazione non scrivibile, ...).
    """
    home = os.path.realpath(os.path.expanduser('~'))
    dest = destination_dir or home
    os.makedirs(dest, exist_ok=True)
    archive = os.path.join(
        dest, 'KodaOS-Backup-%s.tar.gz' % time.strftime('%Y-%m-%d_%H-%M'))

    entries = []
    for rel in ('.config/kodaos', '.local/share/kodaos'):
        path = os.path.join(home, rel)
        if os.path.isdir(path):
            entries.append((path, rel.replace(os.sep, '/')))

    for key in PERSONAL_DIRS:
        try:
            path = subprocess.check_output(['xdg-user-dir', key], text=True,
                                           timeout=10).strip()
        except Exception:
            continue
        real = os.path.realpath(path) if path else ''
        if not real or not os.path.isdir(real) or real == home or real == dest:
            continue
        rel = os.path.relpath(real, home)
        if rel.startswith('..'):
            rel = os.path.basename(real)
        entries.append((real, rel.replace(os.sep, '/')))

    tmpdir = tempfile.mkdtemp(prefix='kodaos-backup-')
    try:
        try:
            dump = subprocess.check_output(['dconf', 'dump', '/'], text=True,
                                           timeout=30)
        except Exception:
            dump = ''
        with open(os.path.join(tmpdir, 'dconf-settings.ini'), 'w',
                  encoding='utf-8') as fh:
            fh.write(dump)
        try:
            packages = subprocess.check_output(
                ['dpkg-query', '-W', '-f=${binary:Package}\\t${Version}\\n'],
                text=True, timeout=60)
        except Exception:
            packages = ''
        with open(os.path.join(tmpdir, 'pacchetti-installati.txt'), 'w',
                  encoding='utf-8') as fh:
            fh.write(packages)

        with tarfile.open(archive, 'w:gz') as tar:
            tar.add(os.path.join(tmpdir, 'dconf-settings.ini'),
                    arcname='impostazioni/dconf-settings.ini')
            tar.add(os.path.join(tmpdir, 'pacchetti-installati.txt'),
                    arcname='impostazioni/pacchetti-installati.txt')
            for path, arcname in entries:
                try:
                    tar.add(path, arcname=arcname)
                except (OSError, tarfile.TarError):
                    continue
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    if not os.path.isfile(archive) or os.path.getsize(archive) == 0:
        raise RuntimeError('archivio di backup non creato')
    return archive


def perform_reset(wipe_files=False):
    """Riporta la sessione allo stato iniziale. Solleva un'eccezione in caso di errore."""
    result = subprocess.run(['dconf', 'reset', '-f', '/'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                            text=True, timeout=60)
    if result.returncode != 0:
        raise RuntimeError((result.stderr or 'dconf non disponibile').strip())

    shutil.rmtree(STATE_DIR, ignore_errors=True)
    for name in ('recently-used.xbel',):
        try:
            os.remove(os.path.join(os.path.expanduser('~/.local/share'), name))
        except OSError:
            pass

    if wipe_files:
        for name in ('DESKTOP', 'DOCUMENTS', 'DOWNLOAD', 'MUSIC',
                     'PICTURES', 'VIDEOS', 'PUBLICSHARE', 'TEMPLATES'):
            try:
                path = subprocess.check_output(['xdg-user-dir', name], text=True).strip()
            except Exception:
                continue
            home = os.path.realpath(os.path.expanduser('~'))
            if not path or not os.path.isdir(path) or os.path.realpath(path) == home:
                continue
            for entry in os.listdir(path):
                target = os.path.join(path, entry)
                if os.path.isdir(target) and not os.path.islink(target):
                    shutil.rmtree(target, ignore_errors=True)
                else:
                    try:
                        os.remove(target)
                    except OSError:
                        pass


def log_out():
    subprocess.Popen(['gnome-session-quit', '--logout', '--no-prompt'],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
