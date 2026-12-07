import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const LOGO = '/usr/share/pixmaps/kodaos-logo.png';
const AVATAR_DIR = '/var/lib/AccountsService/icons';
const DAYS = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
    'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const WALLPAPER_DIR = '/usr/share/backgrounds/kodaos';
const WALLPAPERS = {
    dark: `${WALLPAPER_DIR}/kodaos-dark.jpg`,
    light: `${WALLPAPER_DIR}/kodaos-light.jpg`,
    brand: `${WALLPAPER_DIR}/kodaos-lock.jpg`,
};

function wallpaperPath(choice) {
    if (!choice)
        return WALLPAPERS.brand;
    if (choice.startsWith('custom:')) {
        const path = choice.slice(7).trim();
        return path && GLib.file_test(path, GLib.FileTest.EXISTS) ? path : null;
    }
    if (WALLPAPERS[choice])
        return WALLPAPERS[choice];
    // Convenzione condivisa con koda_common e kodaos-settings:
    // qualsiasi altro id usa kodaos-<id>.jpg (es. kodaos-aurora-dark.jpg).
    const path = `${WALLPAPER_DIR}/kodaos-${choice}.jpg`;
    return GLib.file_test(path, GLib.FileTest.EXISTS) ? path : null;
}

const CARD_STYLE = 'border-radius: 24px; padding: 16px 22px;';

const PASSWORD_STATE = '/run/kodaos/account-passwords';

function passwordState(name) {
    try {
        // Il file è riscritto dal timer kodaos-account-state: il contenuto
        // riflette sempre /etc/shadow, l'età non conta.
        const [, contents] = GLib.file_get_contents(PASSWORD_STATE);
        for (const line of new TextDecoder().decode(contents).split('\n')) {
            const parts = line.trim().split(/\s+/);
            if (parts[0] === name)
                return parts[1] === 'none' ? 'none' : 'set';
        }
    } catch (e) {}
    return 'set';
}


const BUTTON_STYLE =
    'border-radius: 12px; padding: 6px 12px;' +
    'font-family: Inter; font-size: 12px; font-weight: 600;';

function formatBytes(bytes) {
    if (bytes >= 1073741824)
        return `${(bytes / 1073741824).toFixed(1)} GB`;
    if (bytes >= 1048576)
        return `${(bytes / 1048576).toFixed(1)} MB`;
    if (bytes >= 1024)
        return `${(bytes / 1024).toFixed(0)} KB`;
    return `${bytes} B`;
}

function currentUserName() {
    return GLib.get_user_name();
}

function passwdEntries() {
    const entries = [];
    try {
        const [ok, contents] = GLib.file_get_contents('/etc/passwd');
        if (!ok)
            return entries;
        for (const line of new TextDecoder().decode(contents).split('\n')) {
            const parts = line.split(':');
            if (parts.length < 7)
                continue;
            const uid = parseInt(parts[2], 10);
            const shell = parts[6];
            if (isNaN(uid) || uid < 1000 || uid >= 65534)
                continue;
            if (shell.endsWith('nologin') || shell.endsWith('false'))
                continue;
            entries.push({
                name: parts[0],
                fullName: (parts[4] || '').split(',')[0].trim() || parts[0],
                avatar: avatarFor(parts[0]),
            });
        }
    } catch (e) {}
    return entries;
}

function avatarFor(name) {
    const custom = `${AVATAR_DIR}/${name}`;
    if (GLib.file_test(custom, GLib.FileTest.EXISTS))
        return custom;
    return LOGO;
}

export default class KodaLockExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._iface = Gio.Settings.new('org.gnome.desktop.interface');
        this._box = null;
        this._monitorId = 0;
        this._modeId = 0;
        this._lockId = 0;
        this._lockedId = 0;
        this._unlockId = 0;
        this._idleId = 0;
        this._clockId = 0;
        this._fadeId = 0;
        this._logText = '';
        this._savedWallpaper = null;
        this._surface = null;
        this._scrim = null;
        this._clockBox = null;
        this._cssFile = null;
        this._entraReady = false;
        this._guardedDialog = null;
        this._captureHost = null;
        this._cpuPrev = null;
        this._settingsId = this._settings.connect('changed', () => this._rebuild());
        this._themeId = this._iface.connect('changed::color-scheme', () => this._rebuild());
        this._shield = Main.screenShield;

        if (this._shield) {
            this._lockId = this._shield.connect('lock-screen-shown', () => {
                this._sync();
                this._revealLockScreen();
            });
            this._lockedId = this._shield.connect('locked-changed', () => this._sync());
            this._unlockId = this._shield.connect('wake-up-screen', () => this._reposition());
        }
        this._modeId = Main.sessionMode.connect('updated', () => this._sync());
        this._monitorId = Main.layoutManager.connect('monitors-changed',
            () => this._reposition());
        this._loadCss();
        this._trace(`enable shield=${!!this._shield} mode=${Main.sessionMode.currentMode}`);
        this._sync();
    }

    _trace(message) {
        const stamp = GLib.DateTime.new_now_local().format('%H:%M:%S');
        this._logText = `${this._logText}${stamp} ${message}\n`;
        try {
            GLib.file_set_contents('/tmp/koda-lock.log', this._logText);
        } catch (e) {}
    }

    _palette() {
        let dark = true;
        try {
            dark = this._iface.get_string('color-scheme') !== 'prefer-light';
        } catch (e) {}
        return dark
            ? {
                bg: 'rgba(8,12,26,0.62)', border: 'rgba(255,255,255,0.12)',
                text: '#ffffff', title: '#f4f7ff', dim: 'rgba(214,226,255,0.60)',
                faint: 'rgba(214,226,255,0.56)', soft: 'rgba(214,226,255,0.40)',
                btnBg: 'rgba(255,255,255,0.10)', btnBorder: 'rgba(255,255,255,0.14)',
                btnText: '#eef3ff', hoverBg: 'rgba(255,255,255,0.18)',
                activeBg: 'rgba(111,157,255,0.18)', activeBorder: 'rgba(111,157,255,0.45)',
                activeText: '#dfe9ff', cardShadow: '0 22px 60px rgba(0,0,0,0.52)',
                cardInset: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }
            : {
                bg: 'rgba(250,251,255,0.80)', border: 'rgba(20,28,52,0.12)',
                text: '#10162b', title: '#10162b', dim: 'rgba(28,38,64,0.60)',
                faint: 'rgba(28,38,64,0.55)', soft: 'rgba(28,38,64,0.45)',
                btnBg: 'rgba(255,255,255,0.65)', btnBorder: 'rgba(20,28,52,0.12)',
                btnText: '#10162b', hoverBg: 'rgba(20,28,52,0.08)',
                activeBg: 'rgba(43,102,214,0.14)', activeBorder: 'rgba(43,102,214,0.42)',
                activeText: '#16305e', cardShadow: '0 22px 60px rgba(20,28,52,0.20)',
                cardInset: 'inset 0 1px 0 rgba(255,255,255,0.85)',
            };
    }

    _isLocked() {
        try {
            if (this._shield && this._shield.locked)
                return true;
        } catch (e) {}
        // Durante il lock (anche prima che compaia il dialogo di sblocco) il
        // session mode cambia: è il segnale più affidabile su GNOME 48.
        try {
            const mode = Main.sessionMode.currentMode;
            if (mode === 'lock-screen' || mode === 'unlock-dialog')
                return true;
        } catch (e) {}
        try {
            return !!(this._shield && this._shield._dialog &&
                this._shield._lockDialogGroup && this._shield._lockDialogGroup.visible);
        } catch (e) {
            return false;
        }
    }

    _shieldVisible() {
        try {
            if (this._shield && this._shield.visible)
                return true;
        } catch (e) {}
        try {
            const mode = Main.sessionMode.currentMode;
            return mode === 'lock-screen' || mode === 'unlock-dialog';
        } catch (e) {
            return false;
        }
    }

    _sync() {
        const locked = this._isLocked();
        this._trace(`sync locked=${locked} box=${!!this._box}`);
        if (locked) {
            if (!this._box || !this._surface)
                this._build();
        } else {
            if (this._box || this._surface)
                this._destroy();
        }
    }

    _powerOn() {
        // gsd-power spegne il display via DPMS appena il lock diventa attivo
        // (reagisce ad ActiveChanged di ScreenSaver): senza questo il lock
        // resta nero finché non arriva un input. Riaccendiamo con la stessa
        // strada usata da gsd-power e, su X11, con xset come fallback.
        try {
            Gio.DBus.session.call(
                'org.gnome.Mutter.DisplayConfig',
                '/org/gnome/Mutter/DisplayConfig',
                'org.freedesktop.DBus.Properties',
                'Set',
                new GLib.Variant('(ssv)', [
                    'org.gnome.Mutter.DisplayConfig',
                    'PowerSaveMode',
                    new GLib.Variant('u', 1),
                ]),
                null, Gio.DBusCallFlags.NONE, -1, null, null);
        } catch (e) {}
        try {
            if (!Meta.is_wayland_compositor())
                GLib.spawn_command_line_async('xset -display :0 dpms force on');
        } catch (e) {}
    }

    _stripBlur() {
        // Lo sfondo del dialog nativo sta sopra la nostra superficie: lo
        // togliamo per mostrare lo sfondo e lo scrim di KodaOS.
        try {
            const dlg = this._shield ? this._shield._dialog : null;
            const group = dlg ? dlg._backgroundGroup : null;
            if (!group)
                return;
            for (const w of group.get_children()) {
                const fx = w.get_effect ? w.get_effect('blur') : null;
                if (fx)
                    w.remove_effect(fx);
            }
            if (group.visible)
                group.hide();
        } catch (e) {}
    }

    _hideNativeChrome() {
        // Il dialog nativo mostra il proprio orologio (e il suggerimento
        // "Fare clic o premere un tasto"): KodaOS ha già il suo orologio
        // nella card, quindi nascondiamo quello di GNOME.
        try {
            const dlg = this._shield ? this._shield._dialog : null;
            if (dlg && dlg._clock && dlg._clock.visible)
                dlg._clock.hide();
        } catch (e) {}
    }

    _wakeDisplayBurst() {
        this._powerOn();
        for (const ms of [400, 900, 1600, 2400]) {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                if (this._isLocked())
                    this._powerOn();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _revealLockScreen() {
        // GNOME 48 copre la schermata con un lightbox nero finché non arriva
        // un input (Super+L lascia lo schermo nero finché non muovi il
        // mouse). KodaOS mostra subito la propria schermata di blocco.
        // Il fade del lightbox parte a +300 ms (MANUAL_FADE_TIME) e in VM
        // senza GPU può completarsi oltre 2 s dopo: un kill singolo arriva
        // troppo presto e lo schermo resta nero. Lo teniamo spento con un
        // watchdog finché la schermata di blocco è attiva.
        const kill = () => {
            if (!this._shield)
                return;
            for (const lb of [this._shield._longLightbox, this._shield._shortLightbox]) {
                try {
                    if (!lb)
                        continue;
                    lb.remove_all_transitions();
                    lb.opacity = 0;
                    lb.hide();
                } catch (e) {}
            }
        };
        if (this._fadeId) {
            GLib.source_remove(this._fadeId);
            this._fadeId = 0;
        }
        this._entraReady = false;
        this._guardedDialog = null;
        kill();
        this._stripBlur();
        this._hideNativeChrome();
        this._holdLockSurface();
        this._wakeDisplayBurst();
        let ticks = 0;
        this._fadeId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            kill();
            this._hideNativeChrome();
            this._holdLockSurface();
            ticks++;
            if (!this._isLocked() || ticks > 32) {
                this._fadeId = 0;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _rebuild() {
        if (!this._box)
            return;
        this._destroy();
        if (this._isLocked())
            this._build();
    }

    _label(text, size, color, weight = 400) {
        return new St.Label({
            text,
            style: `font-family: Inter; font-size: ${size}px; font-weight: ${weight}; color: ${color};`,
        });
    }

    _userButton(user, active, p) {
        const base = 'spacing: 4px; padding: 6px 10px; border-radius: 14px; ';
        const activeStyle = `background-color: ${p.activeBg}; border: 1px solid ${p.activeBorder};`;
        const idleStyle = `background-color: ${p.btnBg}; border: 1px solid ${p.btnBorder};`;
        const hoverStyle = `background-color: ${p.hoverBg}; border: 1px solid ${p.activeBorder};`;
        const box = new St.BoxLayout({
            vertical: true,
            style: base + (active ? activeStyle : idleStyle),
        });
        const icon = new St.Icon({
            gicon: Gio.icon_new_for_string(user.avatar),
            icon_size: 34,
            style: 'border-radius: 17px;',
        });
        icon.set_x_align(Clutter.ActorAlign.CENTER);
        box.add_child(icon);
        const name = this._label(user.fullName, 10,
            active ? p.activeText : p.dim, 600);
        name.set_x_align(Clutter.ActorAlign.CENTER);
        box.add_child(name);

        const button = new St.Button({
            reactive: true,
            can_focus: true,
            style: 'background: none; border: none; padding: 0;',
            child: box,
        });
        button.connect('clicked', () => {
            if (active)
                return;
            this._switchUser();
        });
        if (!active) {
            button.connect('notify::hover', () => {
                box.style = base + (button.hover ? hoverStyle : idleStyle);
            });
        }
        return button;
    }

    _build() {
        try {
            this._buildUi();
        } catch (e) {
            // Un errore qui lasciava lo schermo nero: mostriamo comunque una
            // card minima con il pulsante di sblocco quando serve.
            this._trace(`build error: ${e}`);
            logError(e, 'KodaOS: schermata di blocco');
            this._buildFallback();
        }
    }

    _buildFallback() {
        this._destroy();
        this._buildSurface();
        const p = this._palette();
        this._box = new St.BoxLayout({
            vertical: true,
            style: `${CARD_STYLE} background-color: ${p.bg}; border: 1px solid ${p.border};`,
        });
        this._box.add_child(this._label('KodaOS', 18, p.title, 700));
        this._box.add_child(this._label('Premi Entra per sbloccare', 12, p.dim, 500));
        this._passwordless = passwordState(currentUserName()) === 'none';
        this._buildEnter(p);
        this._attachBoxTo(this._boxParent());
        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            this._reposition();
            return GLib.SOURCE_REMOVE;
        });
    }

    _buildUi() {
        this._buildSurface();
        const p = this._palette();
        this._buildClock(p);
        this._box = new St.BoxLayout({
            vertical: true,
            reactive: true,
            can_focus: false,
            style: `${CARD_STYLE} background-color: ${p.bg}; border: 1px solid ${p.border};` +
                ` box-shadow: ${p.cardShadow}, ${p.cardInset};`,
        });
        this._box.set_x_align(Clutter.ActorAlign.CENTER);

        const head = new St.BoxLayout({style: 'spacing: 10px;'});
        if (GLib.file_test(LOGO, GLib.FileTest.EXISTS)) {
            head.add_child(new St.Icon({
                gicon: Gio.icon_new_for_string(LOGO),
                icon_size: 26,
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }
        const identity = new St.BoxLayout({vertical: true, style: 'spacing: 0;'});
        identity.add_child(this._label('KodaOS', 14, p.title, 700));
        identity.add_child(this._label('KodaCell · Lorenzo Valente', 9,
            p.faint, 500));
        head.add_child(identity);
        this._box.add_child(head);

        if (this._settings.get_boolean('lock-users')) {
            const users = passwdEntries();
            if (users.length > 1) {
                const row = new St.BoxLayout({
                    style: 'spacing: 8px; margin-top: 8px;',
                });
                row.set_x_align(Clutter.ActorAlign.CENTER);
                for (const user of users)
                    row.add_child(this._userButton(user, user.name === currentUserName(), p));
                this._box.add_child(row);
            }
        }

        this._passwordless = passwordState(currentUserName()) === 'none';
        this._buildEnter(p);
        this._stateId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
            if (!this._isLocked() && !this._shieldVisible()) {
                this._stateId = 0;
                this._destroy();
                return GLib.SOURCE_REMOVE;
            }
            // La superficie e la card possono essere rimaste orfane dopo un
            // cambio monitor o un wake: le riagganciamo senza distruggere.
            if (!this._surface || !this._surface.get_parent())
                this._buildSurface();
            const boxParent = this._boxParent();
            if (this._box && this._box.get_parent() !== boxParent)
                this._attachBoxTo(boxParent);
            this._reposition();
            this._syncPasswordMode();
            this._hideNativeChrome();
            this._holdLockSurface();
            return GLib.SOURCE_CONTINUE;
        });

        this._clockId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 15, () => {
            this._updateClock();
            return GLib.SOURCE_CONTINUE;
        });

        const footer = new St.BoxLayout({style: 'spacing: 8px; margin-top: 8px;'});
        if (this._settings.get_boolean('lock-battery')) {
            this._batteryLabel = this._label('', 11, p.dim, 500);
            footer.add_child(this._batteryLabel);
            // La lettura UPower è un D-Bus sincrono: non deve ritardare la
            // comparsa della schermata di blocco.
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._updateBattery();
                return GLib.SOURCE_REMOVE;
            });
        }

        if (this._settings.get_boolean('lock-users') &&
            !(this._passwordless && passwdEntries().length <= 1)) {
            const spacer = new St.Widget({x_expand: true});
            footer.add_child(spacer);
            const content = new St.BoxLayout({style: 'spacing: 7px;'});
            content.add_child(new St.Icon({
                gicon: Gio.icon_new_for_string('system-users-symbolic'),
                icon_size: 14,
                style: `color: ${p.btnText};`,
            }));
            content.add_child(new St.Label({
                text: 'Cambia utente',
                style: `font-family: Inter; font-size: 12px; font-weight: 600; color: ${p.btnText};`,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            const button = new St.Button({
                reactive: true,
                can_focus: true,
                style: `${BUTTON_STYLE} background-color: ${p.btnBg};` +
                    ` border: 1px solid ${p.btnBorder}; color: ${p.btnText};`,
                child: content,
            });
            button.connect('clicked', () => this._switchUser());
            button.connect('notify::hover', () => {
                button.style = `${BUTTON_STYLE} background-color: ${button.hover ? p.hoverBg : p.btnBg};` +
                    ` border: 1px solid ${p.btnBorder}; color: ${p.btnText};`;
            });
            footer.add_child(button);
        }
        this._box.add_child(footer);

        this._attachBoxTo(this._boxParent());
        this._trace(`build parent=dialog-group surface=${!!this._surface}`);

        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            this._reposition();
            if (!this._box)
                return GLib.SOURCE_REMOVE;

            if (this._box.get_parent())
                this._box.get_parent().set_child_above_sibling(this._box, null);
            this._box.opacity = 0;
            this._box.translation_y = 22;
            this._box.ease({
                opacity: 255,
                translation_y: 0,
                duration: 520,
                mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            });
            this._trace(`shown x=${this._box.x} y=${this._box.y} w=${this._box.width} h=${this._box.height}`);
            return GLib.SOURCE_REMOVE;
        });
    }

    _updateClock() {
        if (!this._clockLabel)
            return;
        const now = GLib.DateTime.new_now_local();
        this._clockLabel.text = '%02d:%02d'.format(now.get_hour(), now.get_minute());
        this._dateLabel.text = '%s %d %s'.format(
            DAYS[now.get_day_of_week() % 7], now.get_day_of_month(), MONTHS[now.get_month() - 1]);
    }

    _clockFont() {
        let family = 'Inter';
        let size = 34;
        let weight = 800;
        try {
            family = this._settings.get_string('lock-clock-font') || family;
            size = this._settings.get_int('lock-clock-size') || size;
            weight = this._settings.get_int('lock-clock-weight') || weight;
        } catch (e) {}
        return {family, size, weight};
    }

    _buildClock(p) {
        this._clockLabel = null;
        this._dateLabel = null;
        this._clockBox = null;
        if (!this._settings.get_boolean('lock-clock') || !this._surface)
            return;
        const font = this._clockFont();
        const box = new St.BoxLayout({
            vertical: true,
            style: 'spacing: 4px;',
        });
        this._clockLabel = new St.Label({
            style: `font-family: ${font.family}; font-size: ${Math.round(font.size * 2.4)}px;` +
                ` font-weight: ${font.weight}; color: ${p.title};` +
                ' text-shadow: 0 2px 18px rgba(0,0,0,0.45);',
        });
        this._clockLabel.set_x_align(Clutter.ActorAlign.CENTER);
        this._dateLabel = new St.Label({
            style: `font-family: ${font.family}; font-size: ${Math.round(font.size * 0.48)}px;` +
                ` font-weight: 500; color: ${p.dim};` +
                ' text-shadow: 0 2px 12px rgba(0,0,0,0.45);',
        });
        this._dateLabel.set_x_align(Clutter.ActorAlign.CENTER);
        box.add_child(this._clockLabel);
        box.add_child(this._dateLabel);
        this._surface.add_child(box);
        this._clockBox = box;
        this._updateClock();
    }

    _buildEnter(p) {
        const wrap = new St.BoxLayout({
            vertical: true,
            style: 'spacing: 6px; margin-top: 12px;',
        });
        const content = new St.BoxLayout({style: 'spacing: 8px;'});
        content.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string('go-next-symbolic'),
            icon_size: 16,
            y_align: Clutter.ActorAlign.CENTER,
            style: `color: ${p.activeText};`,
        }));
        content.add_child(new St.Label({
            text: 'Entra',
            y_align: Clutter.ActorAlign.CENTER,
            style: `font-family: Inter; font-size: 15px; font-weight: 700; color: ${p.activeText};`,
        }));
        const button = new St.Button({
            reactive: true,
            can_focus: true,
            x_align: Clutter.ActorAlign.CENTER,
            style: `border-radius: 14px; padding: 9px 22px;` +
                ` background-color: ${p.activeBg}; border: 1px solid ${p.activeBorder};`,
            child: content,
        });
        const idleStyle = `background-color: ${p.activeBg}; border: 1px solid ${p.activeBorder};`;
        const hoverStyle = `background-color: ${p.hoverBg}; border: 1px solid ${p.activeBorder};`;
        button.connect('clicked', () => this._onEnter());
        button.connect('notify::hover', () => {
            button.style = `border-radius: 14px; padding: 9px 22px;` +
                (button.hover ? hoverStyle : idleStyle);
        });
        wrap.add_child(button);
        const hint = this._label(
            this._passwordless ? 'Nessuna password impostata'
                : 'Premi Entra per inserire la password',
            10, p.faint, 500);
        hint.set_x_align(Clutter.ActorAlign.CENTER);
        wrap.add_child(hint);
        this._box.add_child(wrap);
        this._enterButton = button;
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            if (this._enterButton)
                this._enterButton.grab_key_focus();
            return GLib.SOURCE_REMOVE;
        });
    }

    _syncPasswordMode() {
        const passwordless = passwordState(currentUserName()) === 'none';
        if (passwordless === this._passwordless)
            return;
        this._destroy();
        if (this._isLocked())
            this._build();
    }

    _onEnter() {
        if (this._passwordless) {
            this._unlock();
            return;
        }
        // Solo qui il lock lascia la schermata KodaOS: finché non si preme
        // Entra il prompt di GNOME resta nascosto, anche muovendo il mouse.
        this._entraReady = true;
        try {
            if (this._shield && this._shield._dialog)
                this._shield._dialog.activate();
        } catch (e) {
            logError(e, 'KodaOS: apertura password');
        }
    }

    _guardDialog() {
        // Il dialog nativo apre la pagina password al primo tasto, click,
        // scroll o swipe. Intercettiamo questi canali finché non arriva Entra.
        try {
            const host = this._boxParent();
            if (host && host !== this._captureHost) {
                this._captureHost = host;
                host.connect('captured-event', (actor, event) => this._onCaptured(event));
            }
            const dlg = this._shield ? this._shield._dialog : null;
            if (!dlg || dlg === this._guardedDialog)
                return;
            this._guardedDialog = dlg;
            dlg.connect('key-press-event', () =>
                this._entraReady ? Clutter.EVENT_PROPAGATE : Clutter.EVENT_STOP);
            for (const action of dlg.get_actions()) {
                if (action instanceof Clutter.TapAction)
                    dlg.remove_action(action);
            }
            const adj = dlg._adjustment;
            if (adj) {
                adj.connect('notify::value', () => {
                    if (!this._entraReady && adj.value !== 0)
                        adj.value = 0;
                });
            }
        } catch (e) {}
    }

    _onCaptured(event) {
        if (this._entraReady)
            return Clutter.EVENT_PROPAGATE;
        // La rotella e lo swipe su touchpad aprivano la pagina password:
        // li fermiamo prima che arrivino al dialog.
        try {
            const type = event.type();
            if (type === Clutter.EventType.SCROLL ||
                type === Clutter.EventType.TOUCHPAD_SWIPE ||
                type === Clutter.EventType.TOUCHPAD_PINCH)
                return Clutter.EVENT_STOP;
        } catch (e) {}
        return Clutter.EVENT_PROPAGATE;
    }

    _holdLockSurface() {
        if (this._entraReady)
            return;
        try {
            const dlg = this._shield ? this._shield._dialog : null;
            if (!dlg)
                return;
            this._guardDialog();
            if (dlg._activePage && dlg._activePage === dlg._promptBox)
                dlg._showClock();
        } catch (e) {}
    }

    _unlock() {
        if (!this._passwordless)
            return;
        try {
            Main.screenShield.deactivate(false);
        } catch (err) {
            logError(err, 'KodaOS: sblocco senza password');
        }
    }

    _updateBattery() {
        if (!this._batteryLabel)
            return;
        const battery = this._batteryLevel();
        this._batteryLabel.text = battery === null ? 'Rete elettrica' : `Batteria ${battery}%`;
    }

    _loadCss() {
        // GNOME 48 dipinge #lockDialogGroup con uno sfondo opaco (#222226)
        // sopra _lockScreenGroup: senza renderlo trasparente lo sfondo di
        // blocco KodaOS resterebbe invisibile. L'orologio nativo viene
        // nascosto perché quello KodaOS rispetta le impostazioni.
        try {
            const dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'kodaos']);
            GLib.mkdir_with_parents(dir, 0o755);
            const file = Gio.File.new_for_path(
                GLib.build_filenamev([dir, 'lock-theme.css']));
            GLib.file_set_contents(file.get_path(), `
#lockDialogGroup {
    background-color: transparent;
    background-image: none;
}
.unlock-dialog-clock {
    opacity: 0;
}
`);
            const themeContext = St.ThemeContext.get_for_stage(global.stage);
            const theme = themeContext.get_theme();
            if (theme) {
                try {
                    theme.unload_stylesheet(file);
                } catch (e) {}
                theme.load_stylesheet(file);
                themeContext.set_theme(theme);
            }
            this._cssFile = file;
        } catch (e) {
            logError(e, 'KodaOS: CSS schermata di blocco');
        }
    }

    _unloadCss() {
        if (!this._cssFile)
            return;
        try {
            const themeContext = St.ThemeContext.get_for_stage(global.stage);
            const theme = themeContext.get_theme();
            if (theme) {
                theme.unload_stylesheet(this._cssFile);
                themeContext.set_theme(theme);
            }
        } catch (e) {}
        this._cssFile = null;
    }

    _surfaceParent() {
        // _lockScreenGroup esiste da sempre ed è visibile appena la shield
        // appare: è l'unico punto affidabile per lo sfondo. Il dialog di
        // sblocco viene creato solo al wake e prima di allora è distrutto.
        try {
            if (this._shield && this._shield._lockScreenGroup)
                return this._shield._lockScreenGroup;
        } catch (e) {}
        return Main.uiGroup;
    }

    _boxParent() {
        // _lockDialogGroup è persistente (a differenza di _dialog) e sta
        // sopra lo sfondo: è il posto giusto per la card KodaOS, così i
        // pulsanti restano cliccabili insieme al prompt di GNOME.
        try {
            if (this._shield && this._shield._lockDialogGroup)
                return this._shield._lockDialogGroup;
        } catch (e) {}
        return this._surfaceParent();
    }

    _attachBoxTo(parent) {
        if (!this._box || !parent)
            return;
        if (this._box.get_parent() === parent) {
            this._reposition();
            return;
        }
        if (this._box.get_parent())
            this._box.get_parent().remove_child(this._box);
        parent.add_child(this._box);
        try {
            parent.set_child_above_sibling(this._box, null);
        } catch (e) {}
        this._reposition();
    }

    _lockWallpaperPath() {
        let choice = 'brand';
        try {
            choice = this._settings.get_string('lock-wallpaper') || choice;
        } catch (e) {}
        if (choice === 'auto') {
            try {
                const bg = Gio.Settings.new('org.gnome.desktop.background');
                const uri = bg.get_string('picture-uri-dark') || bg.get_string('picture-uri');
                if (uri && uri.startsWith('file://'))
                    return GLib.filename_from_uri(uri)[0];
            } catch (e) {}
            return wallpaperPath('brand');
        }
        return wallpaperPath(choice) || wallpaperPath('brand');
    }

    _buildSurface() {
        this._destroySurface();
        const monitor = Main.layoutManager.primaryMonitor;
        const path = this._lockWallpaperPath();
        const style = path
            ? `background-image: url("${GLib.filename_to_uri(path, null)}");` +
                ' background-size: cover; background-position: center;'
            : 'background-color: #0b1020;';
        const surface = new St.Widget({
            style,
            x: monitor ? monitor.x : 0,
            y: monitor ? monitor.y : 0,
            width: monitor ? monitor.width : 1920,
            height: monitor ? monitor.height : 1080,
            reactive: false,
            can_focus: false,
        });
        const width = monitor ? monitor.width : 1920;
        const height = monitor ? monitor.height : 1080;
        const scrim = new St.Widget({
            x: 0,
            y: 0,
            width,
            height,
            reactive: false,
            can_focus: false,
            style: 'background-color: rgba(5,8,18,0.42);',
        });
        surface.add_child(scrim);
        const parent = this._surfaceParent();
        parent.add_child(surface);
        // Lo sfondo sta sotto il gruppo del dialog di sblocco, così la
        // password di GNOME resta cliccabile sopra la nostra grafica.
        try {
            const dialogGroup = this._shield ? this._shield._lockDialogGroup : null;
            if (dialogGroup && dialogGroup.get_parent() === parent)
                parent.set_child_below_sibling(surface, dialogGroup);
        } catch (e) {}
        this._surface = surface;
        this._scrim = scrim;
        this._trace(`surface ${path || 'scuro'}`);
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._trace(`surface vis=${surface.mapped} w=${surface.width} h=${surface.height}` +
                ` parentVis=${parent.visible} parentOp=${parent.opacity}` +
                ` groupVis=${this._shield && this._shield._lockScreenGroup
                    ? this._shield._lockScreenGroup.visible : '-'}` +
                ` mode=${Main.sessionMode.currentMode}`);
            return GLib.SOURCE_REMOVE;
        });
    }

    _destroySurface() {
        this._clockBox = null;
        this._clockLabel = null;
        this._dateLabel = null;
        this._scrim = null;
        const surface = this._surface;
        this._surface = null;
        if (!surface)
            return;
        // La card vive nel dialog group, ma durante i rebuild può essere
        // ancora figlia della superficie: distruggere la superficie la
        // eliminerebbe dal C, lasciando this._box già disposed.
        try {
            if (this._box && this._box.get_parent() === surface)
                surface.remove_child(this._box);
        } catch (e) {
            this._box = null;
        }
        try {
            if (surface.get_parent())
                surface.get_parent().remove_child(surface);
            surface.destroy();
        } catch (e) {}
    }

    _switchUser() {
        try {
            GLib.spawn_command_line_async('gdmflexiserver');
        } catch (e) {
            try {
                GLib.spawn_command_line_async('dm-tool switch-to-greeter');
            } catch (err) {
                logError(err, 'KodaOS: cambio utente non disponibile');
            }
        }
    }

    _reposition() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        if (this._surface) {
            this._surface.set_position(Math.round(monitor.x), Math.round(monitor.y));
            this._surface.set_size(Math.round(monitor.width), Math.round(monitor.height));
        }
        if (this._scrim) {
            this._scrim.set_position(0, 0);
            this._scrim.set_size(Math.round(monitor.width), Math.round(monitor.height));
        }
        if (this._clockBox && this._surface) {
            const [, clockNatural] = this._clockBox.get_preferred_size();
            const clockWidth = clockNatural.width > 0 ? clockNatural.width : this._clockBox.width;
            if (clockWidth)
                this._clockBox.set_position(
                    Math.round((monitor.width - clockWidth) / 2), 64);
        }
        if (!this._box)
            return;
        const [, natural] = this._box.get_preferred_size();
        const width = natural.width > 0 ? natural.width : this._box.width;
        const height = natural.height > 0 ? natural.height : this._box.height;
        if (!width || !height)
            return;
        this._box.set_position(
            Math.round((monitor.width - width) / 2),
            Math.round(monitor.height - height - 48));
    }

    _destroy() {
        if (this._fadeId) {
            GLib.source_remove(this._fadeId);
            this._fadeId = 0;
        }
        if (this._idleId) {
            GLib.source_remove(this._idleId);
            this._idleId = 0;
        }
        if (this._clockId) {
            GLib.source_remove(this._clockId);
            this._clockId = 0;
        }
        if (this._stateId) {
            GLib.source_remove(this._stateId);
            this._stateId = 0;
        }
        this._batteryLabel = null;
        this._enterButton = null;
        this._passwordless = false;
        this._entraReady = false;
        this._guardedDialog = null;
        this._captureHost = null;
        if (this._box) {
            const box = this._box;
            this._box = null;
            try {
                if (box.get_parent())
                    box.get_parent().remove_child(box);
                box.destroy();
            } catch (e) {}
            this._trace('destroy');
        }
        this._destroySurface();
    }

    disable() {
        if (this._shield) {
            if (this._lockId) {
                this._shield.disconnect(this._lockId);
                this._lockId = 0;
            }
            if (this._lockedId) {
                this._shield.disconnect(this._lockedId);
                this._lockedId = 0;
            }
            if (this._unlockId) {
                this._shield.disconnect(this._unlockId);
                this._unlockId = 0;
            }
            this._shield = null;
        }
        if (this._modeId) {
            Main.sessionMode.disconnect(this._modeId);
            this._modeId = 0;
        }
        if (this._monitorId) {
            Main.layoutManager.disconnect(this._monitorId);
            this._monitorId = 0;
        }
        if (this._settingsId) {
            this._settings.disconnect(this._settingsId);
            this._settingsId = 0;
        }
        if (this._themeId) {
            this._iface.disconnect(this._themeId);
            this._themeId = 0;
        }
        this._destroy();
        this._unloadCss();
        this._iface = null;
        this._settings = null;
    }
}
