# Realtime try-on dependencies

- @xmaxai/web-sdk 1.1.5 — MIT. The original copyright and permission notice is in `xmax-web-sdk-MIT.txt`. Package and published sources: https://www.npmjs.com/package/@xmaxai/web-sdk/v/1.1.5
- mediabunny 1.65.0 — Mozilla Public License 2.0, reproduced in `mediabunny-MPL-2.0.txt`. Source code is included in the published npm package at https://www.npmjs.com/package/mediabunny/v/1.65.0 (the `src` directory). This project uses the library without modifying its source files and ships it as a separate browser chunk.
- @decartai/sdk 0.2.14 — MIT. The original copyright and permission notice is in `decart-sdk-MIT.txt`. Package: https://www.npmjs.com/package/@decartai/sdk/v/0.2.14
- livekit-client 2.20.2 — Apache License 2.0, reproduced in `livekit-client-Apache-2.0.txt`. Included in the high-quality realtime SDK. https://www.npmjs.com/package/livekit-client/v/2.20.2

These are optional modules loaded by the realtime try-on/recording flow. The application license does not replace these third-party licenses. See the dependency lockfile for transitive packages.

# Interface delight dependencies (ToC redesign, smart-closet-server#238)

- canvas-confetti 1.9.3 — ISC. Notice in `canvas-confetti-ISC.txt`. Loaded on demand only when a real completion is celebrated. https://www.npmjs.com/package/canvas-confetti/v/1.9.3
- motion 12.23.12 — MIT. Notice in `motion-MIT.txt`. Spring animations for the outfit cover cards. https://www.npmjs.com/package/motion/v/12.23.12

# Native application dependencies

- Capacitor 8: `@capacitor/core`, `android`, `ios`, `app`, `filesystem`, `haptics`, `share`, `splash-screen`, `status-bar`, and the build tool `cli` — MIT. Original notices are in `capacitor-*-MIT.txt`. https://github.com/ionic-team/capacitor and https://github.com/ionic-team/capacitor-plugins
