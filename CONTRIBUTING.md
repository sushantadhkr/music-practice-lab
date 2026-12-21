# Contributing to Music Practice Lab

Thanks for taking the time to improve Music Practice Lab. Bug reports, accessibility fixes, documentation updates, and new practice tools are all welcome.

## Ways to contribute

- **Report a bug** with the bug report form. Include steps to reproduce, what you expected, and what happened.
- **Suggest a tool or improvement** with the feature request form. Explain the practice problem it solves, not only the UI you have in mind.
- **Improve the app** by fixing an issue, adding a widget, or polishing an existing workflow.
- **Improve the docs** if something in the README or in-app guidance is unclear.

For usage questions and open-ended ideas, use [GitHub Discussions](https://github.com/sushantadhkr/music-practice-lab/discussions). Please do not include private audio recordings or personal information in issues.

## Local development

You will need Node.js **20.19+** or **22.12+**. Node 22 LTS is recommended.

```bash
git clone https://github.com/sushantadhkr/music-practice-lab.git
cd music-practice-lab
npm ci
npm run dev
```

Before opening a pull request, run:

```bash
npm run lint
npm run build
```

## Pull requests

- Keep each pull request focused on one change or one closely related set of changes.
- Describe the user-facing outcome and how you tested it. A short before/after note or screenshots are helpful for visual changes.
- Run the app and check the affected workflows on desktop and, for layout work, a narrow mobile viewport.
- Make sure keyboard focus, labels, and reduced-motion behavior still work for any UI you add or change.
- Update the README or in-app copy when a change affects how people use a tool.
- Do not add tracking, analytics, accounts, or network uploads of audio or practice data. Music Practice Lab is local-first by design.

## Project conventions

- The UI is built with React function components and hooks. Reuse the shared controls in `src/components/ui/` and the design tokens in `src/styles/` before writing one-off styles.
- Widget metadata lives in `src/lib/widgets.js`, and widget components are mapped in `src/components/widgets/registry.js`. Add both pieces when introducing a tool.
- Keep audio processing inside the browser and release microphone streams and audio nodes when a tool stops.
- Shortcuts should ignore text fields and open dialogs. Use the existing `useHotkey` hook rather than adding ad hoc window listeners.
- Match the existing code style: two-space indentation, double quotes in JavaScript, and a trailing comma where the surrounding file uses one.
- Use clear, scoped commit messages such as `feat(rhythm): add a swing control to the drum machine` or `fix(canvas): keep widgets centered after import`.

## Licensing

By contributing, you agree that your contribution is licensed under the project's [MIT License](./LICENSE). Only submit code, audio, images, or other assets that you created or that can be included under compatible terms.
