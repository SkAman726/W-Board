# W Board

**W Board** is a fast, distraction-free digital note-taking and ink studio designed for handwriting, sketching, and visual thinking on Windows and the web.

---

## Features

- **Smooth Pressure-Sensitive Ink Engine** — Low-latency pen, pencil, fountain pen, brush, and highlighter tools with hardware stylus pressure support, palm rejection, and adjustable smoothing.
- **Compact Radial Tool Wheel** — Keep pens, erasers, undo/redo, text, lasso selection, and curved **Copic / HSL / RGB** color sliders right where you work.
- **Infinite Canvas & Artboards** — Sketch freely on an infinite canvas or switch to fixed artboard sizes (**A4, A3, Letter, 720p, 1080p**, or custom dimensions in `px` / `cm`).
- **Paper Styles** — Instant switching between Blank, Ruled, Boxed (Grid), and Dotted paper.
- **Clean PNG & PDF Export** — Export full pages, notebooks, or exact artboard bounds without UI overlays or guide borders.
- **Inline Rich Text** — Click with the Text tool to type, format, resize, or reposition notes directly on the canvas.
- **Offline-First & Private** — All notebooks, pages, and preferences are stored locally on your device. No account required and no telemetry.
- **In-App Updates** — Get notified automatically when a new release is available.

---

## Download & Installation (Windows)

1. Go to the [Releases](https://github.com/SkAman726/W-Board/releases/latest) page.
2. Download the latest Windows installer: `W Board-Setup-<version>.exe`.
3. Run the installer and follow the setup wizard.

### Windows SmartScreen Notice

Because **W Board** is an independent open-source application, Windows Defender SmartScreen may display a **"Windows protected your PC"** warning when you first run the installer.

To continue installing:
1. Click **More info** on the SmartScreen popup.
2. Click **Run anyway**.

> **Why does this happen?** Windows SmartScreen shows this warning for new or unsigned open-source installers until they build enough reputation or are signed with a trusted certificate. All official builds are compiled directly from this public repository—see [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md) for details.

---

## Quick Shortcuts

| Action | Shortcut |
| --- | --- |
| Pen / Pencil / Fountain / Brush | `P` / `I` / `F` / `B` |
| Highlighter | `H` |
| Eraser (press again to return to previous tool) | `E` |
| Text Tool | `T` |
| Shape Tool (hold `Shift` for straight lines/arrows) | `S` |
| Lasso / Select | `L` / `V` |
| Pan Canvas | Hold `Space` + Drag / Middle Mouse |
| Reset Zoom to 100% | Double-click Zoom `%` |
| Undo / Redo | `Ctrl + Z` / `Ctrl + Y` |

---

## Running from Source

### Prerequisites
- [Node.js](https://nodejs.org/) (v20 or newer)

### Development
```bash
# Install dependencies
npm install

# Run web dev server (http://localhost:3000)
npm run dev

# Run Electron desktop app in development
npm run electron:dev
