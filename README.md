<div align="center">
  <img src=".github/logo.png" alt="tosu" />
</div>

<br>

<p align="center">
  <a href="https://github.com/tosuapp/tosu/releases/latest"><img alt="Download" src="https://img.shields.io/github/v/release/tosuapp/tosu?style=for-the-badge&label=download&color=005EB8" /></a>
  <a href="https://discord.gg/WX7BTs8kwh"><img alt="Discord" src="https://img.shields.io/badge/discord-join-5865F2?style=for-the-badge&logo=discord&logoColor=white" /></a>
  <a href="https://github.com/tosuapp/counters/tree/master/counters"><img alt="Overlays" src="https://img.shields.io/badge/overlays-browse-005EB8?style=for-the-badge" /></a>
</p>

<br>

**tosu** is an open-source overlay tool for [osu!](https://osu.ppy.sh/), built by the community for the community. It reads the game and hands the data to overlays, so your stream or in-game overlay can show live pp, accuracy, hit error and more.

It works on osu! stable, osu! lazer and the osu! tourney client, and it runs on your own machine. Overlays made for gosumemory or StreamCompanion work without changes.

<br>

## Features

┃ **Supports all official clients**: osu! stable, osu! lazer, osu! tourney.<br>
┃ **Drop-in replacement**: compatible with gosumemory and StreamCompanion overlays.<br>
┃ **Web dashboard**: manage your overlays and change settings directly from the web.<br>
┃ **In-game overlay**: ships with an in-game editor, profiles, a configurable toggle keybind and adjustable frame rate.<br>
┃ **Overlay library**: tosu manages its own overlay library, so downloading an overlay is one click.<br>
┃ **Per-overlay settings**: customize your overlays as you like (on overlays that support it).<br>

<br>

## Comparison

tosu is the only one of the three that supports osu! stable, osu! lazer and osu! tourney.

✅ - supported, ❌ - not supported, ⚠️ - partial.

| | tosu | gosumemory | StreamCompanion |
| --- | --- | --- | --- |
| osu! stable | ✅ | ✅ | ✅ |
| osu! lazer | ✅ | ❌ | ❌ |
| osu! tourney | ✅ | ⚠️<sup>1</sup> | ❌ |
| gosumemory overlays | ✅ | ✅ | ❌ |
| StreamCompanion overlays | ✅ | ❌ | ✅ |
| Remote overlay library | ✅ | ❌<sup>2</sup> | ❌<sup>2</sup> |
| Per-overlay settings | ✅ | ❌ | ❌ |
| Overlay profiles | ✅ | ❌ | ❌ |
| In-game overlay | ✅ | ✅ | ✅ |
| Linux | ✅ | ✅ | ❌ |
| Active development | ✅ | ❌<sup>3</sup> | ✅ |

<sub><sup>1</sup> gosumemory can read the tourney client, but per-client pp, leaderboard and grades don't work in tourney mode.<br><sup>2</sup> tosu is the only one with an online overlay library; gosumemory and StreamCompanion ship a bundled set.<br><sup>3</sup> gosumemory's last release was December 2023.</sub>

<br>

## In-game overlay

Powered by [asdf-overlay](https://github.com/storycraft/asdf-overlay) (thanks storycraft). Windows only for now.

- Enable it under **Settings → Overlay → In-Game Overlay** in the dashboard.
- Press `Control + Shift + Space` to toggle the in-game editor (the keybind is configurable).
- The overlay frame rate is set under **Overlay Frame Rate**, 60 by default.

<br>

## For developers

Everything is local, on port `24050`.

- a gosumemory-compatible socket at `/ws`
- tosu's own schema at `/websocket/v2`, plus a high-frequency `/websocket/v2/precise` for hit error and key overlays
- an overlay settings API: define settings in your overlay, and users change them from the dashboard
- a [JavaScript SDK](https://github.com/tosuapp/counters/blob/master/quickstart/js/socket.js) that handles connections, filters and settings

Start at [the wiki](https://github.com/tosuapp/tosu/wiki).

If you want to publish an overlay in the official repository, read the [contribution rules](https://github.com/tosuapp/counters/blob/master/CONTRIBUTING.md).

<br>

## Platform notes

- **Linux**: osu! stable was tested through [osu-winello](https://github.com/NelloKudo/osu-winello/tree/main) on Arch Linux; lazer with the official AppImage and the Flatpak build.
- If a custom wine prefix breaks the working directory, set `TOSU_OSU_PATH` (for example `TOSU_OSU_PATH=/home/kotrik/.local/share/osu-wine/osu!`).

<br>

## Maintainers

This is a list of the awesome people that are part of the tosu team:

- **KotrikD** ([github](https://github.com/KotRikD) ∙ [twitter](https://twitter.com/kotrik0) ∙ [kotrik.ru](http://kotrik.ru) ∙ [email](mailto:i@kotrik.ru))<br>↦ Project Lead, Developer<br><br>
- **스도리 (storycraft)** ([github](https://github.com/storycraft) ∙ [twitter](https://twitter.com/storycraft8814) ∙ [pancake.sh](https://pancake.sh))<br>↦ Developer (in-game overlay, lazer pp calculator)<br><br>
- **GabuTheDev** ([github](https://github.com/GabuTheDev) ∙ [twitter](https://x.com/gabuthedev) ∙ [osu!](https://osu.ppy.sh/users/GabuTheDev) ∙ [email](mailto:contact@gabu.moe) ∙ [ko-fi](https://ko-fi.com/gabuthedev))<br>↦ Developer, Community Lead, Overlay Repository Maintainer<br><br>

### Alumni

- **xxCherry** ([github](https://github.com/xxCherry))<br>↦ Former Developer (memory reading, lazer compatibility)<br><br>

## Contributors

Contributions, issues and feature requests are welcome. Take a look at the [issues page](https://github.com/tosuapp/tosu/issues) and the [contributing guide](https://github.com/tosuapp/tosu/blob/master/CONTRIBUTING.md).

Thanks to everyone who has contributed:

<a href="https://github.com/tosuapp/tosu/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=tosuapp/tosu" alt="Contributors" />
</a>

<br>

## Star History

<a href="https://www.star-history.com/#tosuapp/tosu&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=tosuapp/tosu&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=tosuapp/tosu&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=tosuapp/tosu&type=Date" />
 </picture>
</a>

<br>

## Thanks

Free code signing on Windows is provided by [SignPath.io](https://signpath.io/), with a certificate from the [SignPath Foundation](https://signpath.org/).

<br>

## License

Copyright © 2023-2026 [Mikhail Babynichev](https://github.com/KotRikD).<br>
This project is [LGPL-3.0](https://github.com/tosuapp/tosu/blob/master/LICENSE) licensed.
