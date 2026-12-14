# KodaOS

[![License: GPL](https://img.shields.io/badge/license-GPL-blue.svg)](#license)
[![Debian 13](https://img.shields.io/badge/Debian-13_trixie-A81D33?logo=debian&logoColor=white)](https://www.debian.org/)
[![GNOME 48](https://img.shields.io/badge/GNOME-48-4A86CF?logo=gnome&logoColor=white)](https://www.gnome.org/)
[![ISO 2.87 GB](https://img.shields.io/badge/ISO-2.87_GB-informational)](#quick-start)

A privacy-first desktop Linux distribution based on **Debian 13 (trixie)** with **GNOME 48**. Zero telemetry, zero analytics, no account required. Free software under GPL with public sources.

KodaOS is the main product of **KodaCell**, an independent software project founded by Lorenzo Valente. Commercial name: **KodaOS 1.0**. Current technical version: **1.0.4**.

- Website: https://kodacell.vercel.app
- Coming from Windows? Migration guide: https://kodacell.vercel.app/windows-to-linux
- Contact: kodacell.info@gmail.com

![KodaOS desktop](assets/shot-desktop.png)
![KodaOS settings](assets/shot-settings.png)
![KodaOS guided setup](assets/shot-oobe.png)


## Features

- **Zero telemetry, zero analytics, no account required.** The distribution itself does not collect usage data. This is a design choice, not a promise of absolute anonymity.
- **Guided first-run setup in 11 steps**, available in the live session and after installation.
- **Debian 13 (trixie) base + GNOME 48 desktop.**
- **Wine 10.0** integrated with the **App Windows** app to run `.exe` / `.msi` files. Compatibility is **not guaranteed** for every program.
- **Five dock layouts:** bottom, left, right, compact, smart.
- **KodaGuard** app included.
- **Two-channel updates:** Debian for the system, KodaCell for its own components. Updates do **not** touch personal files.
- **Boot menu:** when starting from the USB stick, KodaOS waits for your choice: start the live session or install to disk.
- **One Settings app:** KodaOS Settings is the only settings app; the Debian/GNOME Settings app is removed and stays removed after updates.
- **Auto-reboot updates:** on the installed system, after a KodaOS or Debian update the PC reboots automatically (10-second countdown) and comes back with the update applied, without losing personal files.
- **Preinstalled:** Firefox ESR, LibreOffice, file manager, terminal.
- **Free software, GPL, public sources.**

## Requirements

| Item | Minimum |
|---|---|
| Architecture | x86_64 |
| RAM | 2 GB |
| Disk | 20 GB |
| Firmware | BIOS or UEFI (hybrid ISO) |

## Quick start

### 1. Download the ISO

Hybrid BIOS+UEFI ISO, 2.87 GB (2,874,736,640 bytes):

https://pub-ed2bdd355faa470a91cfe6fecccc8541.r2.dev/KodaOS-1.0.4.iso

### 2. Verify SHA-256

Expected:

```
941244fe8faf03476d166fc7858e16e1a8910f15a672283179e609a4aeda6e95
```

Linux / macOS:

```bash
sha256sum KodaOS-1.0.4.iso
```

Windows (PowerShell):

```powershell
Get-FileHash .\KodaOS-1.0.4.iso -Algorithm SHA256
```

Windows (cmd):

```bat
certutil -hashfile KodaOS-1.0.4.iso SHA256
```

If the hash does not match, do not use the file. Download again from the official link.

### 3. Write the USB stick

Use one of:

- **Rufus** (Windows): select the ISO. For hybrid ISOs, use DD mode if prompted.
- **balenaEtcher** (Windows / macOS / Linux): select the ISO and the target USB drive.
- **dd** (Linux / macOS): replace `/dev/sdX` with your actual USB device. This erases the target drive.

```bash
sudo dd if=KodaOS-1.0.4.iso of=/dev/sdX bs=4M status=progress oflag=sync
```

Warning: double-check the device name. Writing to the wrong device destroys data.

### 4. Boot and install

Boot from the USB stick (BIOS or UEFI). Try the live session, or start the installation. Follow the guided 11-step setup. Minimum 20 GB disk for installation.

## Updates

KodaOS uses two separate update channels:

- **Debian channel:** system updates from Debian 13 (trixie).
- **KodaCell channel:** updates for KodaCell's own components.

The channels are kept separate, and updates do not touch your personal files.

## Sources and license

KodaOS is free software under **GPL**. Public sources (tarball):

https://pub-ed2bdd355faa470a91cfe6fecccc8541.r2.dev/KodaOS-1.0.4-sorgenti.tar.gz

You can inspect, build, and modify the sources. See the `LICENSE` file in this repo for the exact GPL terms.

## Links

- Website: https://kodacell.vercel.app
- ISO download: https://pub-ed2bdd355faa470a91cfe6fecccc8541.r2.dev/KodaOS-1.0.4.iso
- Sources: https://pub-ed2bdd355faa470a91cfe6fecccc8541.r2.dev/KodaOS-1.0.4-sorgenti.tar.gz
- YouTube: https://www.youtube.com/@kodacell
- TikTok: https://www.tiktok.com/@kodacell_official
- Windows to Linux guide: https://kodacell.vercel.app/windows-to-linux (Italian: https://kodacell.vercel.app/passare-da-windows-a-linux)
- Contact: kodacell.info@gmail.com

## Honest limits

KodaOS is a small independent project, not a large team. Wine compatibility varies per program. "Privacy-first" means the distribution collects no usage data; third-party apps you install have their own policies. It is not a promise of absolute anonymity. Feedback and contributions are welcome.

---

## Italiano

**KodaOS** è una distribuzione Linux desktop basata su **Debian 13 (trixie)** con **GNOME 48**. Zero telemetria, zero analytics, nessun account richiesto. Software libero GPL con sorgenti pubbliche.

KodaOS è il prodotto principale di **KodaCell**, progetto software indipendente fondato da Lorenzo Valente. Nome commerciale: **KodaOS 1.0**. Versione tecnica corrente: **1.0.4**.

### Caratteristiche

- Zero telemetria, zero analytics, nessun account richiesto. La distribuzione non raccoglie dati d'uso. È una scelta di progettazione, non una promessa di anonimato assoluto.
- Configurazione iniziale guidata in 11 passaggi, live e installato.
- Base Debian 13 (trixie) + desktop GNOME 48.
- Wine 10.0 con app **App Windows** per eseguire `.exe` / `.msi`. Compatibilità **non garantita** per ogni software.
- Cinque layout del dock: basso, sinistra, destra, compatto, intelligente.
- App **KodaGuard** inclusa.
- Aggiornamenti su due canali separati: Debian per il sistema, KodaCell per i componenti propri. Non toccano i file personali.
- Menu di avvio da chiavetta con scelta: sessione live o installazione su disco (nessun avvio automatico).
- Una sola app Impostazioni: quella Debian/GNOME viene rimossa e resta rimossa anche dopo gli aggiornamenti.
- Aggiornamenti con riavvio automatico: sul sistema installato, al termine di un aggiornamento KodaOS o Debian il PC si riavvia da solo (conto alla rovescia di 10 secondi) e torna con l'aggiornamento applicato, senza perdere i file personali.
- Preinstallati: Firefox ESR, LibreOffice, file manager, terminale.

### Requisiti minimi

| Voce | Minimo |
|---|---|
| Architettura | x86_64 |
| RAM | 2 GB |
| Disco | 20 GB |
| Firmware | BIOS o UEFI (ISO ibrida) |

### Avvio rapido

1. Scarica la ISO ibrida BIOS+UEFI da 2,87 GB: https://pub-ed2bdd355faa470a91cfe6fecccc8541.r2.dev/KodaOS-1.0.4.iso
2. Verifica lo SHA-256: `941244fe8faf03476d166fc7858e16e1a8910f15a672283179e609a4aeda6e95` (`sha256sum KodaOS-1.0.4.iso` su Linux/macOS; `Get-FileHash .\KodaOS-1.0.4.iso -Algorithm SHA256` su PowerShell).
3. Scrivi la USB con Rufus, balenaEtcher o `dd` (sostituisci `/dev/sdX` con il dispositivo corretto; l'operazione cancella la chiavetta).
4. Avvia da USB (BIOS o UEFI), prova la live o installa, segui la configurazione guidata in 11 passaggi. Minimo 20 GB di disco.

### Aggiornamenti

Due canali separati: Debian per il sistema, KodaCell per i componenti propri. I file personali non vengono toccati.

### Sorgenti e licenza

Software libero GPL. Sorgenti pubbliche: https://pub-ed2bdd355faa470a91cfe6fecccc8541.r2.dev/KodaOS-1.0.4-sorgenti.tar.gz

### Link

Sito: https://kodacell.vercel.app | Guida Windows → Linux: https://kodacell.vercel.app/passare-da-windows-a-linux | YouTube: https://www.youtube.com/@kodacell | TikTok: https://www.tiktok.com/@kodacell_official | Contatto: kodacell.info@gmail.com

### Limiti onesti

Progetto indipendente piccolo, non un grande team. La compatibilità Wine varia per programma. Privacy-first significa che la distribuzione non raccoglie dati d'uso; le app di terze parti hanno le loro policy. Non è anonimato assoluto. Feedback e contributi benvenuti.
