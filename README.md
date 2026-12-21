<div align="center">
  <a href="https://sushantadhkr.github.io/music-practice-lab/" title="Open Music Practice Lab">
    <img src="./public/music-practice-lab.svg" width="96" alt="Music Practice Lab logo" />
  </a>

  <h1>Music Practice Lab</h1>

  <p>A calm, modular studio for practice, theory, ear training &amp; play.</p>

  <p>
    <a href="https://sushantadhkr.github.io/music-practice-lab/"><img src="https://img.shields.io/badge/LIVE_DEMO-Open_the_studio-274638?style=for-the-badge&logo=githubpages&logoColor=f9f7ee" alt="Open the live demo" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-c78f74?style=for-the-badge" alt="MIT license" /></a>
    <img src="https://img.shields.io/badge/PWA-Installable-274638?style=for-the-badge&logo=pwa&logoColor=f9f7ee" alt="Installable PWA" />
    <a href="https://github.com/sushantadhkr/music-practice-lab/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/sushantadhkr/music-practice-lab/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI status" /></a>
  </p>
</div>

<p align="center">
  <a href="https://sushantadhkr.github.io/music-practice-lab/">
    <img src="./public/og-image.png" alt="Music Practice Lab — a calm, modular studio for practice, theory, ear training, and play" width="100%" />
  </a>
</p>

**Music Practice Lab** is an open-source, local-first music practice studio for desktop and mobile. Keep a metronome, tuner, drone, harmony labs, ear-training drills, rhythm games, a recorder, a looper, and a practice planner in one flexible workspace — and arrange the tools to fit the way you actually practice.

[**Open the live app →**](https://sushantadhkr.github.io/music-practice-lab/) · [Report a bug](https://github.com/sushantadhkr/music-practice-lab/issues/new/choose) · [Request a feature](https://github.com/sushantadhkr/music-practice-lab/issues/new/choose) · [Join the discussion](https://github.com/sushantadhkr/music-practice-lab/discussions)

## Highlights

- **A workspace that fits your practice** — pan and zoom an infinite canvas, drag and resize widgets, collapse or focus on one tool, and keep separate workspaces for different sessions.
- **23 focused practice tools** — rhythm and time, pitch and ear training, harmony and fretboard, recording, looping, planning, and notes.
- **Made for every screen** — the full canvas on larger displays and an automatic one-widget compact mode on phones.
- **Installable and offline-ready** — install the PWA for an app-like experience, with an offline app shell for the core interface.
- **Local-first and private** — no account, no ads, no analytics, and no backend. Audio is processed in your browser and never uploaded.
- **Fast keyboard workflows** — add tools, find widgets, jump between workspaces, and control core tools without leaving the keyboard.
- **Built for everyone** — light and dark themes, accessible controls, and keyboard navigation throughout the app.

## What's inside

| Area | Tools |
| --- | --- |
| **Rhythm & time** | Metronome, Tap Tempo, Timer, Stopwatch, Drum Machine, Rhythm Trainer, Beatkeeper |
| **Pitch & ear** | Tuner, Drone, Ear Trainer, Note Generator, Pitch Pop, Melody Echo |
| **Harmony & fretboard** | Chords (progression generator, chord library, One-Minute Changes), Scales, Circle of Fifths, Transposer, Fretboard Trainer, Fretle |
| **Studio & notes** | Practice Planner, Note, Recording, Looper |

The tools are registered as widgets, so you can add multiple timers, stopwatches, practice planners, and notes alongside the rest of your setup. Most other tools are singletons to keep audio state predictable.

## Getting started

### Requirements

- [Node.js](https://nodejs.org/) **20.19+** or **22.12+** (Node 22 LTS recommended)
- npm (bundled with Node.js)

### Run locally

```bash
git clone https://github.com/sushantadhkr/music-practice-lab.git
cd music-practice-lab
npm install
npm run dev
```

Vite prints the local development URL. No server, database, or API keys are required.

### Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run lint` | Run ESLint across the project |
| `npm run build` | Create a production build in `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run deploy` | Build and publish `dist/` to the `gh-pages` branch |

The app is a static PWA, so the production build can be hosted on any static file host. The current Vite config uses `/music-practice-lab/` as its base path for GitHub Pages.

## Keyboard shortcuts

Global shortcuts are ignored while typing in a field or while a dialog is open.

| Shortcut | Action |
| --- | --- |
| <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> | Open the add-widget palette |
| <kbd>/</kbd> | Find and jump to a widget on the canvas |
| <kbd>1</kbd>–<kbd>9</kbd>, <kbd>0</kbd> | Switch workspace (`0` selects the tenth) |
| <kbd>Esc</kbd> | Close the active sheet, menu, or dialog |

Widget shortcuts are scoped to the tool that registers them:

| Shortcut | Tool |
| --- | --- |
| <kbd>Space</kbd> or <kbd>M</kbd> | Start or pause the Metronome |
| <kbd>+</kbd> / <kbd>-</kbd> | Raise or lower Metronome BPM |
| <kbd>N</kbd> | Generate the next note |
| <kbd>T</kbd> | Start or pause the Timer |
| <kbd>S</kbd> | Start or pause the Stopwatch |
| <kbd>U</kbd> | Start or stop the Tuner microphone |
| <kbd>R</kbd> | Start or stop Recording |
| <kbd>Space</kbd> | Tap along during a Rhythm Trainer or Beatkeeper tap phase |

## Tech stack

| Layer | Technology |
| --- | --- |
| UI | [React 19](https://react.dev/), JavaScript, [Lucide](https://lucide.dev/) icons |
| Build | [Vite 7](https://vite.dev/) |
| Styling | [Tailwind CSS 4](https://tailwindcss.com/) with the custom Sage Atelier design tokens |
| Audio | Web Audio API and MediaRecorder |
| Offline | Web app manifest and a custom service worker |
| Storage | Browser `localStorage` for workspaces, settings, and notes |
| Quality | ESLint and a GitHub Actions CI workflow |
| Hosting | GitHub Pages |

## Privacy & data

Music Practice Lab is designed to keep your practice private:

- There is no account system, backend, advertising, or analytics.
- Microphone access is requested only by tools that need it, and audio is processed locally with the Web Audio API and MediaRecorder.
- Workspaces, widget positions and settings, notes, theme choice, and view mode are stored in your browser's `localStorage`.
- Audio recordings and loops are handled in the browser and are not uploaded anywhere.
- Clearing the site's storage resets the workspace and preferences.

If you install the PWA, the service worker caches the app shell so the interface can stay available offline.

## Project structure

```text
src/
├── components/
│   ├── layout/     Canvas, compact mode, workspaces, header, search/add sheets
│   ├── widgets/    The 23 practice tools and their music primitives
│   └── ui/         Shared accessible controls and dialogs
├── context/        Theme and widget-activity state
├── hooks/          Keyboard, audio-device, pitch, PWA, and media hooks
├── lib/            Widget catalog, workspace storage, audio and music engines
├── styles/         Sage Atelier design tokens and component styles
└── data/           Chord and scale reference data
```

## Contributing

Contributions of all sizes are welcome — new practice tools, bug fixes, accessibility improvements, and documentation updates. Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request, and use the issue templates when reporting a problem or suggesting an idea.

For usage questions and open-ended ideas, start a [GitHub Discussion](https://github.com/sushantadhkr/music-practice-lab/discussions).

## License

Released under the [MIT License](./LICENSE).

## Credits

- Icons by [Lucide](https://lucide.dev/)
- Built with [React](https://react.dev/), [Vite](https://vite.dev/), and [Tailwind CSS](https://tailwindcss.com/)
- Created and maintained by [Sushant Adhikari](https://github.com/sushantadhkr)

---

<p align="center"><strong>Practice deliberately. Keep what works.</strong></p>
