# Desktop window icons

PNG sizes used by the Automated Testing Framework desktop window and the packaged executable. Filenames are still `mmg-logo-*` from the fork. The product name is ATF.

| File | Size | Usage |
|------|------|--------|
| `mmg-logo-16.png` | 16×16 | Small UI chrome |
| `mmg-logo-24.png` | 24×24 | Compact header |
| `mmg-logo-32.png` | 32×32 | Header bar, favicon |
| `mmg-logo-64.png` | 64×64 | Retina header |
| `mmg-logo-128.png` | 128×128 | Larger chrome |
| `mmg-logo-256.png` | 256×256 | Windows app icon |
| `mmg-logo-1024.png` | 1024×1024 | High-DPI packaging source |
| `mmg-logo-4096.png` | 4096×4096 | Master archive |

Replace the full set together when the mark changes.

Referenced from:

- `src/shared/brand.ts` — size constants and filenames
- `src/renderer/components/AppShell.tsx` — header logo
- `src/main/appIcon.ts` — window / taskbar icon path
- desktop `package.json` → `build.icon` — packaged executable icon
