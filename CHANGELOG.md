# Changelog — KodaOS

## 1.0.4 — 2026-12-14
- Sessione live senza "Configurazione iniziale": l'app di setup compare solo sul sistema installato.
- Menu KodaOS: "Installa KodaOS su disco" solo in live; sul sistema installato resta "Configurazione iniziale".
- Rimossa la seconda app Impostazioni (GNOME/Debian): resta solo KodaOS Impostazioni, con diversione dpkg e rimozione anche dopo gli aggiornamenti.
- Menu di avvio da chiavetta senza avvio automatico: si sceglie tra Avvia KodaOS (live), Installa KodaOS su disco e Avvia in modalità sicura.
- Aggiornamenti con riavvio automatico: al termine di un aggiornamento KodaOS o Debian il sistema installato si riavvia da solo (conto alla rovescia di 10 secondi) e torna con l'aggiornamento applicato, senza toccare i dati. Corretto il bug di quoting di `kodaos-settings` che impediva l'avvio del prompt di riavvio.

## 1.0.3 — 2026-12-07
- Wi-Fi nella configurazione iniziale (live e installato): rilevamento reale della scheda via sysfs/rfkill, retry, messaggi corretti quando l'adattatore manca; autorizzazione sudo con finestra grafica dedicata (`kodaos-askpass`).
- Password facoltativa nell'installer: i campi vuoti sono accettati e l'account viene configurato per l'accesso senza password (`kodaos-empty-password`).
- Schermata di installazione a tema scuro con logo KodaCell visibile (stylesheet QSS + slide dedicate).
- L'icona "Installa KodaOS" viene rimossa dal menu app a installazione conclusa (e sugli aggiornamenti dei sistemi installati).
- `/etc/kodaos-version` incluso nella ISO per il canale di aggiornamento in-app.

## 1.0.2 — 2026-11-22
- Pacchetto cumulativo `kodacell-system`: script Wi-Fi, OOBE, prompt di riavvio, policy Firefox, homepage, regola udev e unit di sistema.

## 1.0.1 — 2026-11-19
- Primo canale di aggiornamento in-app (manifest + deb), fix orologio e Wi-Fi.

## 1.0 — 2026-11-22
- Prima release pubblica: Debian 13 trixie + GNOME 48, configurazione iniziale in 11 passaggi, Wine 10.0, cinque layout del dock, KodaGuard, zero telemetria.