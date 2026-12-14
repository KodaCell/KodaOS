import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const ABOUT_PAGE = 'file:///usr/share/kodaos/about/index.html';
const LOGO = '/usr/share/pixmaps/kodaos-logo.png';
const APPGRID = '/usr/local/bin/kodaos-appgrid';
const IFACE = 'org.gnome.desktop.interface';

function userName() {
    try {
        const [ok, contents] = GLib.file_get_contents('/etc/passwd');
        if (!ok)
            return GLib.get_user_name();
        const who = GLib.get_user_name();
        for (const line of new TextDecoder().decode(contents).split('\n')) {
            const parts = line.split(':');
            if (parts[0] !== who)
                continue;
            const gecos = (parts[4] || '').split(',')[0].trim();
            return gecos || who;
        }
    } catch (e) {}
    return GLib.get_user_name();
}

function isLive() {
    return GLib.file_test('/run/live/medium', GLib.FileTest.EXISTS) ||
        GLib.file_test('/lib/live/mount/medium', GLib.FileTest.EXISTS);
}

export default class KodaMenuExtension extends Extension {
    enable() {
        this._iface = Gio.Settings.new(IFACE);

        // Profilo animazioni: la shell rilegge il fattore di velocità quando
        // l'utente lo cambia dalle Impostazioni, senza riavviare la sessione.
        this._animSettings = null;
        this._animId = 0;
        try {
            this._animSettings = Gio.Settings.new('org.gnome.shell.extensions.koda-widgets');
            this._animId = this._animSettings.connect('changed::animation-profile',
                () => this._applyMotion());
            this._applyMotion();
        } catch (e) {
            this._animSettings = null;
        }

        this._button = new PanelMenu.Button(0.0, 'KodaOS', false);
        this._button.add_style_class_name('kodaos-menu-button');

        // Il tema shell chiaro può lasciare testo/icone bianchi sul pannello
        // chiaro: GNOME 48 non espone più St.CssProvider, quindi carichiamo
        // un foglio CSS nel tema della shell.
        this._panelCss = null;
        try {
            const dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'kodaos']);
            GLib.mkdir_with_parents(dir, 0o755);
            this._panelCss = Gio.File.new_for_path(
                GLib.build_filenamev([dir, 'panel-theme.css']));
        } catch (e) {
            this._panelCss = null;
        }

        const head = new St.BoxLayout({
            y_align: Clutter.ActorAlign.CENTER,
            style: 'spacing: 7px;',
        });
        if (GLib.file_test(LOGO, GLib.FileTest.EXISTS)) {
            // Il logo ufficiale è line-art bianca: sul pannello chiaro
            // sparisce. In tema chiaro gli mettiamo dietro un badge scuro,
            // così resta sempre visibile senza alterare il logo.
            const badge = new St.Bin({
                style_class: 'kodaos-menu-logo-badge',
                y_align: Clutter.ActorAlign.CENTER,
            });
            badge.set_child(new St.Icon({
                gicon: Gio.icon_new_for_string(LOGO),
                icon_size: 17,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            head.add_child(badge);
        }
        head.add_child(new St.Label({
            text: 'KodaOS',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'kodaos-menu-label',
        }));
        this._button.add_child(head);

        this._buildMenu();
        Main.panel.addToStatusArea('kodaos-menu', this._button, 0, 'left');
        this._button.menu.connect('open-state-changed', () => this._applyTheme());

        this._themeId = this._iface.connect('changed::color-scheme', () => this._applyTheme());
        this._applyTheme();

        // Il pulsante "app" del dock deve aprire la griglia KodaOS, non la
        // panoramica di GNOME.
        this._patchOverview();

        this._setupMode = false;
        this._setupOwner = false;
        this._setupRestarts = 0;
        this._startupHandled = false;
        this._dockTimers = [];
        this._setupWatchId = 0;
        this._setupFallback = 0;
        this._setupOverviewId = Main.overview.connect('showing', () => {
            if (this._setupMode && !Main.layoutManager._startingUp)
                Main.overview.hide();
        });
        // In live la configurazione iniziale non esiste: niente attesa,
        // pannello e dock restano visibili da subito.
        if (!isLive()) {
            this._setupWatchId = Gio.bus_watch_name(
                Gio.BusType.SESSION, 'com.kodacell.Setup', Gio.BusNameWatcherFlags.NONE,
                () => this._enterSetup(true), () => this._setupStopped());
            if (!GLib.file_test(this._doneFile(), GLib.FileTest.EXISTS)) {
                this._enterSetup();
                this._setupFallback = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 25, () => {
                    this._setupFallback = 0;
                    if (this._setupMode && !this._setupOwner)
                        this._leaveSetup();
                    return GLib.SOURCE_REMOVE;
                });
            }
        }

        // Nascondere la panoramica durante l'animazione di avvio del compositor
        // la interrompe: dash-to-dock e le icone del desktop restano senza
        // stage view (invisibili ma cliccabili). Aspettiamo la fine dell'avvio.
        if (Main.layoutManager._startingUp) {
            this._startupId = Main.layoutManager.connect('startup-complete', () => {
                this._startupId = 0;
                this._afterStartup();
            });
            this._startupFallback = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 6000, () => {
                this._startupFallback = 0;
                this._afterStartup();
                return GLib.SOURCE_REMOVE;
            });
        } else {
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._afterStartup();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _afterStartup() {
        if (this._startupHandled)
            return;
        // Se il compositor sta ancora avviando l'animazione, nascondere la
        // panoramica la interrompe: aspettiamo startup-complete. Marcare il
        // lavoro come fatto qui impedirebbe al segnale successivo di
        // nascondere una panoramica comparsa durante l'avvio.
        if (Main.layoutManager._startingUp)
            return;
        this._startupHandled = true;
        // La panoramica non deve mai comparire al primo avvio: durante la
        // configurazione iniziale mostra il desktop e la X che chiude la
        // finestra di setup, lasciando l'utente su un desktop incompleto.
        if (!Main.sessionMode.isGreeter) {
            try {
                Main.overview.hide();
            } catch (e) {}
        }
        this._ensureDockSoon(2000);
        this._ensureDockSoon(4000, true);
    }

    _ensureDockSoon(delay, force = false) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._dockTimers = this._dockTimers.filter(t => t !== id);
            this._ensureDock(force);
            return GLib.SOURCE_REMOVE;
        });
        this._dockTimers.push(id);
    }

    _ensureDock(force = false) {
        const dock = this._dockActor();
        if (!dock)
            return;
        if (this._setupMode) {
            dock.opacity = 0;
            return;
        }
        if (Main.layoutManager._startingUp && !force)
            return;
        if (dock.opacity !== 255)
            dock.opacity = 255;
        try {
            const dash = dock.dash;
            if (dash) {
                if (dash.opacity !== 255)
                    dash.opacity = 255;
                if (dash.translation_x !== 0)
                    dash.translation_x = 0;
                if (dash.translation_y !== 0)
                    dash.translation_y = 0;
                dash.queue_relayout();
                dash.queue_redraw();
            }
            // Se l'avvio è stato interrotto lo slider resta a slide_x 0 e il
            // dock ha altezza zero: l'attore non ottiene mai una stage view e
            // non viene disegnato. Lo riportiamo nello stato "aperto".
            if (dock._slider && dock._slider.slide_x !== 1)
                dock._slider.slide_x = 1;
        } catch (e) {}
        dock.queue_relayout();
        dock.queue_redraw();
        try {
            Main.uiGroup.queue_relayout();
        } catch (e) {}
        try {
            global.stage.queue_relayout();
        } catch (e) {}
    }

    _doneFile() {
        return GLib.build_filenamev([GLib.get_user_config_dir(), 'kodaos', 'setup-done']);
    }

    _dockActor() {
        try {
            const named = global.stage.get_actor_by_name('dashtodockContainer');
            if (named)
                return named;
            for (const actor of Main.uiGroup.get_children()) {
                if (actor.name === 'dashtodockContainer')
                    return actor;
            }
        } catch (e) {}
        return null;
    }

    _enterSetup(fromWatch = false) {
        if (fromWatch)
            this._setupOwner = true;
        if (this._setupFallback) {
            GLib.source_remove(this._setupFallback);
            this._setupFallback = 0;
        }
        if (this._setupMode)
            return;
        this._setupMode = true;
        try {
            Main.panel.hide();
        } catch (e) {}
        this._dock = this._dockActor();
        // Non usare hide(): dash-to-dock resta convinto di essere visibile e
        // dopo show() le icone rimangono a opacità zero. L'opacità è sicura.
        if (this._dock)
            this._dock.opacity = 0;
        if (!Main.layoutManager._startingUp) {
            try {
                Main.overview.hide();
            } catch (e) {}
        }
    }

    _leaveSetup() {
        this._setupOwner = false;
        if (!this._setupMode)
            return;
        this._setupMode = false;
        try {
            Main.panel.show();
        } catch (e) {}
        if (this._dock && this._dock.get_parent())
            this._dock.opacity = 255;
        this._dock = null;
        this._applyTheme();
        this._ensureDockSoon(500);
        this._ensureDockSoon(1800);
    }

    _setupStopped() {
        if (isLive()) {
            this._leaveSetup();
            return;
        }
        if (GLib.file_test(this._doneFile(), GLib.FileTest.EXISTS) ||
            this._setupRestarts >= 2) {
            this._leaveSetup();
            return;
        }
        // La configurazione è terminata senza completare il primo avvio:
        // la riapriamo invece di mostrare il desktop.
        this._setupRestarts += 1;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
            if (this._setupMode)
                this._spawn('/usr/local/bin/kodaos-setup --autostart');
            return GLib.SOURCE_REMOVE;
        });
    }

    _buildMenu() {
        const menu = this._button.menu;

        const hero = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'kodaos-hero',
        });
        const heroBox = new St.BoxLayout({vertical: true, style: 'spacing: 2px;'});
        const heroRow = new St.BoxLayout({style: 'spacing: 10px;'});
        if (GLib.file_test(LOGO, GLib.FileTest.EXISTS)) {
            const badge = new St.Bin({
                style_class: 'kodaos-hero-logo-badge',
                y_align: Clutter.ActorAlign.CENTER,
            });
            badge.set_child(new St.Icon({
                gicon: Gio.icon_new_for_string(LOGO),
                icon_size: 34,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            heroRow.add_child(badge);
        }
        const heroText = new St.BoxLayout({vertical: true, style: 'spacing: 1px;'});
        heroText.add_child(new St.Label({
            text: userName(),
            style_class: 'kodaos-hero-name',
        }));
        heroText.add_child(new St.Label({
            text: 'KodaOS 1.0 · KodaCell',
            style_class: 'kodaos-hero-sub',
        }));
        heroRow.add_child(heroText);
        heroBox.add_child(heroRow);
        hero.add_child(heroBox);
        menu.addMenuItem(hero);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._addItem('system-users-symbolic', 'Cambia utente', () => {
            this._switchUser();
        });
        this._addItem('view-app-grid-symbolic', 'Tutte le applicazioni', () => {
            this._openAppGrid();
        });
        this._addItem('security-high-symbolic', 'KodaGuard · Antivirus', () => {
            this._spawn('/usr/local/bin/kodaos-antivirus');
        });
        this._addItem('preferences-system-symbolic', 'Impostazioni KodaOS', () => {
            this._spawn('/usr/local/bin/kodaos-settings');
        });
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._addItem('utilities-terminal-symbolic', 'Terminale', () => {
            this._spawn('gnome-terminal');
        });
        this._addItem('application-x-executable-symbolic', 'App Windows', () => {
            this._spawn('/usr/local/bin/kodaos-windows');
        });
        if (isLive()) {
            this._addItem('system-software-install-symbolic', 'Installa KodaOS su disco', () => {
                this._spawn('/usr/local/bin/kodaos-install');
            });
        } else {
            this._addItem('preferences-desktop-symbolic', 'Configurazione iniziale', () => {
                this._spawn('/usr/local/bin/kodaos-setup');
            });
        }

        this._themeItem = this._addItem('weather-clear-night-symbolic', this._themeLabel(), () => {
            this._toggleTheme();
        });

        this._addItem('edit-clear-all-symbolic', 'Ripristina KodaOS…', () => {
            this._spawn('/usr/local/bin/kodaos-reset');
        });
        this._addItem('help-about-symbolic', 'Informazioni su KodaOS', () => {
            this._spawn(`xdg-open ${ABOUT_PAGE}`);
        });
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._addItem('system-lock-screen-symbolic', 'Blocca schermo', () => {
            try {
                Main.screenShield.lock(true);
            } catch (e) {
                this._spawn('loginctl lock-session');
            }
        });
        this._addItem('system-shutdown-symbolic', 'Spegni', () => {
            this._powerOff();
        });
    }

    _powerOff() {
        try {
            Gio.DBus.system.call(
                'org.freedesktop.login1', '/org/freedesktop/login1',
                'org.freedesktop.login1.Manager', 'PowerOff',
                new GLib.Variant('(b)', [true]), null,
                Gio.DBusCallFlags.NONE, 8000, null, null);
        } catch (e) {
            logError(e, 'KodaOS: spegnimento');
            this._spawn('systemctl poweroff --no-block');
        }
    }

    _themeLabel() {
        try {
            const scheme = this._iface ? this._iface.get_string('color-scheme') : 'prefer-dark';
            return scheme === 'prefer-light' ? 'Passa al tema scuro' : 'Passa al tema chiaro';
        } catch (e) {
            return 'Cambia tema';
        }
    }

    _toggleTheme() {
        const dark = this._iface.get_string('color-scheme') !== 'prefer-light';
        this._spawn(`/usr/local/bin/kodaos-theme ${dark ? 'light' : 'dark'}`);
        if (this._themeItem)
            this._themeItem.label.text = dark ? 'Passa al tema scuro' : 'Passa al tema chiaro';
    }

    _addItem(iconName, label, callback) {
        const item = new PopupMenu.PopupImageMenuItem(label, iconName);
        item.connect('activate', callback);
        this._button.menu.addMenuItem(item);
        return item;
    }

    _switchUser() {
        try {
            GLib.spawn_command_line_async('gdmflexiserver');
        } catch (e) {
            try {
                GLib.spawn_command_line_async('dm-tool switch-to-greeter');
            } catch (err) {
                this._spawn('loginctl lock-session');
            }
        }
    }

    _openAppGrid() {
        if (this._setupMode)
            return;
        if (GLib.file_test(APPGRID, GLib.FileTest.EXISTS | GLib.FileTest.IS_EXECUTABLE)) {
            this._spawn(APPGRID);
            return;
        }
        Main.overview.showApps();
    }

    _patchOverview() {
        const hasGrid = GLib.file_test(APPGRID, GLib.FileTest.EXISTS | GLib.FileTest.IS_EXECUTABLE);
        if (hasGrid && !Main.overview._kodaOriginalShow) {
            // dash-to-dock apre le app con overview.show(APP_GRID) (2), non
            // con showApps(): senza questo aggancio il pulsante del dock
            // apre la panoramica GNOME invece della griglia KodaOS.
            Main.overview._kodaOriginalShow = Main.overview.show.bind(Main.overview);
            Main.overview.show = state => {
                if (this._setupMode)
                    return;
                if (state === 2) {
                    if (Main.overview.visible)
                        Main.overview.hide();
                    this._spawn(APPGRID);
                    return;
                }
                Main.overview._kodaOriginalShow(state);
            };
        }
        if (Main.overview._kodaOriginalShowApps)
            return;
        Main.overview._kodaOriginalShowApps = Main.overview.showApps.bind(Main.overview);
        Main.overview.showApps = () => {
            if (this._setupMode)
                return;
            if (hasGrid)
                this._spawn(APPGRID);
            else
                Main.overview._kodaOriginalShowApps();
        };
    }

    _unpatchOverview() {
        if (Main.overview._kodaOriginalShow) {
            Main.overview.show = Main.overview._kodaOriginalShow;
            delete Main.overview._kodaOriginalShow;
        }
        if (!Main.overview._kodaOriginalShowApps)
            return;
        Main.overview.showApps = Main.overview._kodaOriginalShowApps;
        delete Main.overview._kodaOriginalShowApps;
    }

    _isLight() {
        try {
            return this._iface.get_string('color-scheme') === 'prefer-light';
        } catch (e) {
            return false;
        }
    }

    _applyMotion() {
        if (!this._animSettings)
            return;
        let profile = 'koda';
        try {
            profile = this._animSettings.get_string('animation-profile');
        } catch (e) {}
        const factors = {koda: 1.0, fedora: 0.9, fast: 0.7, off: 1.0};
        const factor = factors[profile] ?? 1.0;
        try {
            const settings = St.Settings.get();
            if (settings.slow_down_factor !== factor)
                settings.slow_down_factor = factor;
        } catch (e) {}
    }

    _applyTheme() {
        const light = this._isLight();
        const targets = [];

        targets.push(Main.panel);
        if (this._button && this._button.menu && this._button.menu.box)
            targets.push(this._button.menu.box);
        try {
            const dock = global.stage.get_actor_by_name('dashtodockContainer');
            if (dock)
                targets.push(dock);
        } catch (e) {}

        for (const actor of targets) {
            if (light)
                actor.add_style_class_name('kodaos-light');
            else
                actor.remove_style_class_name('kodaos-light');
        }

        if (this._panelCss) {
            const css = light ? `
#panel.kodaos-light.kodaos-light {
    background-color: rgba(250,251,255,0.97);
    box-shadow: 0 1px 0 rgba(20,28,52,0.10);
}
#panel.kodaos-light.kodaos-light .panel-button,
#panel.kodaos-light.kodaos-light .panel-button *,
#panel.kodaos-light.kodaos-light .clock-display,
#panel.kodaos-light.kodaos-light .clock-display * {
    color: #10162b;
}
#panel.kodaos-light.kodaos-light .panel-button:hover,
#panel.kodaos-light.kodaos-light .panel-button:focus {
    background-color: rgba(20,28,52,0.08);
}
#panel.kodaos-light.kodaos-light .kodaos-menu-logo-badge {
    background-color: #0f1524;
    border-radius: 6px;
    padding: 2px;
}
.kodaos-light .kodaos-hero-logo-badge {
    background-color: #0f1524;
    border-radius: 9px;
    padding: 4px;
}
` : '';
            try {
                const themeContext = St.ThemeContext.get_for_stage(global.stage);
                const theme = themeContext.get_theme();
                if (theme) {
                    try {
                        theme.unload_stylesheet(this._panelCss);
                    } catch (e) {}
                    if (css) {
                        GLib.file_set_contents(this._panelCss.get_path(), css);
                        theme.load_stylesheet(this._panelCss);
                        themeContext.set_theme(theme);
                    }
                }
            } catch (e) {
                logError(e, '[koda-no-overview] css pannello');
            }
        }

        if (this._themeItem)
            this._themeItem.label.text = this._themeLabel();
    }

    _spawn(command) {
        try {
            GLib.spawn_command_line_async(command);
        } catch (e) {
            logError(e, `KodaOS: impossibile eseguire ${command}`);
        }
    }

    disable() {
        if (this._startupId) {
            Main.layoutManager.disconnect(this._startupId);
            this._startupId = 0;
        }
        if (this._startupFallback) {
            GLib.source_remove(this._startupFallback);
            this._startupFallback = 0;
        }
        for (const id of this._dockTimers || [])
            GLib.source_remove(id);
        this._dockTimers = [];
        if (this._setupFallback) {
            GLib.source_remove(this._setupFallback);
            this._setupFallback = 0;
        }
        if (this._setupWatchId) {
            Gio.bus_unwatch_name(this._setupWatchId);
            this._setupWatchId = 0;
        }
        if (this._setupOverviewId) {
            Main.overview.disconnect(this._setupOverviewId);
            this._setupOverviewId = 0;
        }
        this._leaveSetup();
        if (this._themeId) {
            this._iface.disconnect(this._themeId);
            this._themeId = 0;
        }
        if (this._animId && this._animSettings) {
            this._animSettings.disconnect(this._animId);
            this._animId = 0;
        }
        this._animSettings = null;
        try {
            St.Settings.get().slow_down_factor = 1.0;
        } catch (e) {}
        this._unpatchOverview();
        this._applyTheme();
        if (this._panelCss) {
            try {
                const themeContext = St.ThemeContext.get_for_stage(global.stage);
                const theme = themeContext.get_theme();
                if (theme) {
                    theme.unload_stylesheet(this._panelCss);
                    themeContext.set_theme(theme);
                }
            } catch (e) {}
            this._panelCss = null;
        }
        try {
            Main.panel.remove_style_class_name('kodaos-light');
        } catch (e) {}
        if (this._button) {
            this._button.destroy();
            this._button = null;
        }
        this._iface = null;
    }
}
