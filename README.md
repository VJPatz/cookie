# 🐾 Cookie

**A little puppy who lives in your browser.** Pet him, feed him, throw his ball, teach him tricks and tuck him into bed.

Real-time 3D, installable on your phone, works offline. No build step, no accounts, no tracking.

<img src="assets/screenshots/play.jpg" alt="Cookie sitting in his garden with his tongue out" width="280">

**[▶ Play with Cookie](https://VJPatz.github.io/cookie/)** · best on a phone

---

## Why Cookie exists

Cookie was built for a loved one.

The project has a smaller goal: open it, get greeted by a happy puppy, and leave feeling a bit better. That shaped a few decisions:

- **He is always pleased to see you.** Time away makes him hungry and eager to play.
- **Nothing to buy, nothing to sign up for.** No ads, no analytics, no server.
- **His memories stay with you.** Everything is saved on your own device.

If someone close to you could use a puppy, fork him and make him theirs.

## What he can do

| | |
|---|---|
| **Pet** | Stroke him and he leans in, eyes closed |
| **Feed** | He trots over to his bowl and eats |
| **Fetch** | Tap the button or flick the ball; he brings it back |
| **Tricks** | Sit, Down, Paw, Speak, Spin and Bow, with mastery that grows through practice |
| **Dig** | Once a day he sniffs out one of 12 treasures, from common to legendary |
| **Sleep** | Send him to bed, or let him go when he is tired |
| **Photo** | Take a snapshot and share it |

Left alone, he makes his own choices: exploring, sniffing, chasing butterflies, getting the zoomies, or coming over to ask for a game. The garden follows your local time, from daylight to night.

## Tech stack

| Area | Choice |
|---|---|
| Rendering | [Three.js](https://threejs.org) (WebGL 2), vendored |
| Language | Vanilla JavaScript, native ES modules |
| Build | None: the repository is the site |
| App shell | PWA with web manifest and service worker |
| Storage | `localStorage` |
| Audio | Web Audio API, synthesised at runtime (no sound files) |
| Tests | Node's built-in test runner, on GitHub Actions |
| Asset pipeline | Python (NumPy, SciPy, OpenCV) |

There are no npm dependencies.

## How it works

**Fur.** The coat has two layers. Concentric shells of the skin form a dense undercoat, where a shader decides, per pixel, whether a hair still exists at that height. Hair length and combing direction are stored per vertex in the model.

**Movement.** There are no baked animation clips. Spine posture and two-bone leg IK are computed every frame in `rig.js`, which is pure maths with no Three.js dependency, so it can be tested in Node.

**Behaviour.** Cookie runs a small utility AI. Hunger, energy, fun and affection, plus the time of day and what he has learned to enjoy, weight each possible activity, and he picks from the result. Micro-expressions such as head tilts, yawns, sneezes and nose licks are layered on top.

**Performance.** Quality presets set fur layers, hair count, grass density and shadow size. In Auto mode the app sheds detail when the frame rate drops.

**Offline.** The service worker precaches every source file, and a test fails if one is missing from the list.

## Project structure

```
├── index.html               App shell and UI markup
├── manifest.webmanifest     Install metadata, icons, shortcuts
├── sw.js                    Offline cache
├── src/
│   ├── main.js              Entry point and frame loop
│   ├── config.js            Quality presets
│   ├── dog/                 Model, rig, eyes, undercoat, long coat
│   ├── behaviour/           Brain, locomotion, expressions, treasures
│   ├── world/               Garden, sky, foliage, dirt
│   ├── game/                Ball physics, touch input
│   ├── ui/                  HUD, sheets, toasts
│   ├── pwa/                 Install, updates, photo sharing
│   └── core/                Save data, audio
├── styles/                  CSS
├── assets/                  Model, icons, screenshot
├── tests/                   Behaviour and project tests
├── tools/                   Dev server, model build script
└── vendor/                  Three.js
```

## Run it locally

Requires Node 20 or newer. There is nothing to install.

```bash
npm run dev    # http://localhost:5173
npm test
```

Add `?hour=21` to the URL to preview the garden at any hour.

## Deploy

1. Push the repository to GitHub.
2. Go to **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
3. For later releases, bump `VERSION` in `sw.js` so installed copies pick up the change.

## Make him yours

| To change | Edit |
|---|---|
| His name | In the app: tap his name to open the Hub |
| Default name for new players | `src/behaviour/defaults.js` |
| Personality and activities | `src/behaviour/brain.js` |
| Treasures | `src/behaviour/treasures.js` |
| Coat colour and proportions | `tools/build_dog.py`, then rebuild the model |

The build script needs the original base model, which is not included here. See [CREDITS.txt](CREDITS.txt) for the source.

## Credits and licence

- **Code:** [MIT](LICENSE)
- **Dog model:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), adapted from ["Labrador Dog"](https://sketchfab.com/3d-models/labrador-dog-1f56cfbab07e4fe49b5d9e521c82073a) by kenchoo. Full attribution is in [CREDITS.txt](CREDITS.txt); please keep it if you fork.
- **Three.js:** MIT
