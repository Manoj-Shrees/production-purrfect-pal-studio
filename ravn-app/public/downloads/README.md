# RAVN macOS Installer Drop Folders (`/downloads/macos/`)

Place notarized macOS `.dmg` installers at these exact file paths under `ravn-app/public/downloads/macos/`:

| Product | Exact File Path on Disk | Website & Button Link |
| --- | --- | --- |
| **Ravn DM (Download Manager)** | `ravn-app/public/downloads/macos/Ravn DM/Ravn-Universal.dmg` | `/downloads/macos/Ravn%20DM/Ravn-Universal.dmg` |
| **Ravn RP (Remote Play)** | `ravn-app/public/downloads/macos/Ravn RP/Ravn-RP-Universal.dmg` | `/downloads/macos/Ravn%20RP/Ravn-RP-Universal.dmg` |
| **Ravn VP (Video Player)** | `ravn-app/public/downloads/macos/Ravn VP/Ravn-VP-Universal.dmg` | `/downloads/macos/Ravn%20VP/Ravn-VP-Universal.dmg` |

Root browse directory: `https://ravn.purrfectpal.studio/downloads/macos/`

While `Ravn-RP-Universal.dmg` or `Ravn-VP-Universal.dmg` has not been uploaded yet, clicking their `.dmg` link falls back cleanly via Express (`@ravn_api`) to their official Apple App Store / release target instead of showing a 404.
