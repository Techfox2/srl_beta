# The game as an app

Two questions, answered on 24 December 2026: how the game could become an iPhone app, and how it could become a Windows program. The iPhone app exists as a project since 26 December, see [The app project](#the-app-project). Windows has not been started. The short version:

| | First | Then | Only if it has to be |
| --- | --- | --- | --- |
| **iPhone** | The web version on the home screen. It exists. | The same game in an app (Capacitor), first for testers, then in the store | A renderer of our own for Apple's chips |
| **Windows** | An .exe with Electron. The earlier project has everything for it. | Force feedback through Windows itself, Steam | A lighter shell (Tauri), or a rewrite in a game engine |

One rule holds for both: there is one game, written once. An app is a shell round it. As soon as there are two games, one of them gets old.

## iPhone

### What there is today

The web version can be put on the home screen, runs full screen there and starts without a connection (`public/manifest.webmanifest`, `public/sw.js`). [Since iOS 26 every page opens as an app of its own when it is added to the home screen](https://heise.de/-10749652). It costs nothing, needs nobody's permission, and an update is there the moment it is on the server.

What it can't do: hold the picture sideways, let the phone tremble on a kerb, keep saves safe from somebody who clears their browser, or be found in the App Store.

### The options

| Option | What it is | Work | What you get | What it costs you |
| --- | --- | --- | --- | --- |
| **A. Home screen** | The website, better prepared: a proper start picture, a clear hint how to install it | Small | Everybody can play today | No store, no vibration, no sideways lock |
| **B. Capacitor** | An Xcode project that carries the finished game inside and shows it in Apple's web view. Small plugins talk to the phone. | Medium | App Store and TestFlight, vibration, sideways lock, saves as files, later Game Center | Apple's yearly fee, a Mac for building, Apple's review |
| **C. Own shell in Swift** | The same idea without a framework | Medium to large | Full control, one dependency less | Everything Capacitor does already has to be written and looked after |
| **D. Own renderer** | Story, rules and physics stay, but the picture is drawn with Metal | Very large | The most speed, 120 pictures a second, less heat | A second version of about sixty surfaces and the whole interface |
| **E. Game engine** | A new game in Unity, Unreal or Godot | A new project | Tools, consoles | Everything that exists |

### Recommendation: A now, B next, D only with a measurement in hand

The lean graphics path is what makes B sensible: it was built for exactly this web view. These are the facts that decide the rest:

- **60 pictures a second is the ceiling in a web view.** The switch that lifts it in Safari [doesn't reach apps](https://bugs.webkit.org/show_bug.cgi?id=294338), and [developers report the same](https://developer.apple.com/forums/thread/796512). The lean path draws 60 at most anyway. Whoever wants 120 needs D.
- **Apple turns down wrapped websites.** Games have been [refused as "minimum functionality"](https://developer.apple.com/forums/thread/806726) too. The answer is to be an app: every file on board, playable in a tunnel, vibration, controllers, saves that survive. The [rules](https://developer.apple.com/app-store/review/guidelines/) also say that an app "may not download, install, or execute code which introduces or changes features", so new versions go through the store and not through our server.
- **Money and machines.** The [developer account costs 99 dollars a year](https://developer.apple.com/programs/). Building needs Xcode, so a Mac or a rented one in the cloud. [Uploads have to be made with Xcode 26 or newer](https://capawesome.io/blog/xcode-26-requirement-for-capacitor-apps/). Capacitor 9.2 runs on iOS 16 and up, it says so in its own package.
- **Testers first.** TestFlight takes [up to 10,000 people from outside](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers), and usually only the first build of a version is looked at closely.

### The app project

Everything is in `app/`. The game is not written a second time: `npm run build:app` builds the same files as for the web into `dist-app`, and they are copied into the app. After that nothing is loaded from anywhere. Without a line everything works but online play.

| File in `app/ios/App/App/` | What it does |
| --- | --- |
| `GameViewController.swift` | The web view with the game. Puts the save back before the game starts if the web view has lost it, and starts again if iOS has ended the page to save memory |
| `Keeper.swift` | The save as a file of its own, which is also part of the phone's backup |
| `Feel.swift` | Trembling: deep off the road, fine on kerbs and sliding tyres, a knock for hits |
| `Shell.swift` | What the game may ask for. Its other end is `src/client/shell.ts`, which does nothing in a browser |
| `App.swift`, `AppDelegate.swift` | No status bar, no swiping out of a race by accident, sideways while racing |

**Building it** takes a Mac with the newest Xcode and Node 24:

```
npm ci && cd app && npm ci
SRL_SERVER=<address of your game server> npm run sync
npm run open
```

Then choose your iPhone at the top of Xcode and press Run. Without `SRL_SERVER` the app has no server for online play.

**Without a Mac,** `.github/workflows/ios.yml` does it on one of GitHub's. It builds the app, plays a race on a simulated iPhone, deletes everything the web view has stored and checks that the save comes back. The pictures are attached to the run. The address of the server comes from the repository variable `SRL_SERVER` (Settings, Secrets and variables, Actions, Variables).

**Two things are for good once the app is in the store:** the bundle id `app.srl.league` and the name. Until then both can change, in `app/capacitor.config.json` and the project's settings.

**What a simulator can't say:** how fast and how warm a real phone runs, how the trembling feels, and how steering by turning the phone works in the app.

### What comes first, in this order

1. **An evening on real iPhones with the web version.** One older, one new. Frame rate, heat after twenty minutes, sound, steering. Everything after this depends on the answer, and it costs nothing. Settings, Picture has the two switches for it: the graphics path, and 60 or 30 pictures a second.
2. **The app project with all files inside.** Built, see above. Copying saves to iCloud is not needed any more: with a racing licence they are online.
3. **What only an app can do.** Built: vibration for kerbs, gravel, gear changes and hits. To try on a real phone: pausing when somebody calls, and the engine coming back afterwards.
4. **TestFlight** with ten people you know. Then a hundred you don't.
5. **The store page:** pictures, age rating, a privacy page. Without an account nothing leaves the phone, except what somebody writes to you under TFX Labs, with the circuit, the car, the browser and the last errors. With one, an e-mail address, a name, the career and the settings are on the server. `PrivacyInfo.xcprivacy` says so to Apple, and the store page has to say the same.
6. **Later:** ranked results in Game Center, signing in with Apple for accounts, an iPad layout.

**When D would be right:** if a recent iPhone can't hold 60 on the lean path, and the measurement says that the time goes into the web view and not into the picture itself. Until then every hour is better spent on the lean path, because it helps Android, tablets and old laptops as well.

**To settle before any store:** the real circuits carry the names of their places. Some of those names are also somebody's trademark. For a web prototype that is one thing, for a product in a store it is another. The league's own circuits have no such question, so the store version could start with them.

## Windows

### Does the language matter?

Less than one would think. The physics takes a small part of each picture, the rest is the graphics chip, and that does the same work whoever asks it to. In Electron and in Tauri the game runs in the same browser engine as today, which hands its drawing to Direct3D.

What an own window does bring, whatever it is written in:

- It can insist on the fast graphics chip. On laptops with two of them a browser can end up on the slow one.
- No tabs, no extensions, nothing that slows down a page in the background.
- Refresh rates above 60 and pictures without waiting for the screen, for those who want that.
- Saves as files, full screen as a real window mode, one icon on the desktop.
- **Real force feedback.** In Chrome and Edge the game can move many wheels, but not those of every maker, and Firefox and Safari can't do it at all. A program can use what Windows offers for wheels, which is nearly all of them.

### The options

| Option | Download | Same as today? | Good | Bad |
| --- | --- | --- | --- | --- |
| **Electron** | About 110 MB plus 28 MB game | Yes, it brings its own browser engine | The game that is tested is the game that ships. Steam bindings exist. The earlier project has the wrapper, the installer and the build on GitHub. | Large, and a new browser version means a new release |
| **Tauri 2** (Rust) | A few MB plus 28 MB game | Nearly: it uses the engine that is part of Windows | Small, light on memory. [That engine is on every Windows 11 PC](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution). | Whatever version the PC has is what the game gets. [The Steam overlay is hard to get over it](https://www.construct.net/en/blogs/ashleys-blog-2/trying-show-steam-overlay-1861). Wheels have to be tested first. |
| **Own shell** (C# or C++ with the same engine as Tauri) | A few MB plus 28 MB game | Nearly, like Tauri | No framework | Installer, updates and saves have to be written |
| **Game engine or C++** | 100 MB and up | No | Fastest on weak PCs, consoles possible later | The whole game again: surfaces, interface, story, online play |

The 110 MB are measured, not guessed: the installer of the earlier project came to 108 MB compressed with 4 MB of game in it (its decision 0012).

### Recommendation: Electron

It is the one that "just works without much compromise". Every test this game has runs in the same engine that Electron carries, so what works here works there. The size is no obstacle on a PC, where a racing game with 140 MB is a small one.

And most of it exists. `desktop/` in the earlier project has the window, saves as files with a backup, a locked-down bridge between game and system, an installer and a portable .exe from one configuration, and a build on a Windows machine at GitHub with a test that starts the finished program.

The steps, in this order:

1. Carry `desktop/` over and let it show this game. The game's files go inside, online play talks to the server's address.
2. Fast graphics chip, refresh rate, full screen, saves as files with a way to bring the career over from the browser ("Pack a save" does that already).
3. Force feedback for wheels through Windows. A browser reaches only some of them, and this is the best reason for the .exe.
4. Installer and portable .exe from GitHub. Unsigned at first, so Windows warns before the first start. A certificate removes the warning and costs money every year.
5. Steam, if it should go there. [The overlay needs a special start option in Electron](https://github.com/JamesMoulang/electron-steam-notes) and by all reports works on Windows only.

**When Tauri would be right:** if the download size becomes a reason why people don't try it, and a wheel, a controller and the sound have been tested in it on two or three PCs. The game itself wouldn't change, only the shell.

**When an engine would be right:** if the game should go to consoles, or if weak PCs are the main audience. Then the physics, the rules, the story and the models could be taken along, and everything you see would be new.
