# Irish Grammar Checker

A grammar checker for Irish that runs entirely in your browser (or in the Android
app): your text never leaves your device. It marks words and phrases that look wrong, such as a missing
or unnecessary mutation, a noun that should be in the genitive, a repeated word or
a non-standard spelling, says why, and where it can, offers a one-click fix.

It is based on a TypeScript port of [An Gramadóir](https://cadhan.com/gramadoir/),
the Irish grammar checker by Kevin P. Scannell, and most of the word list is his
work. An Gramadóir's grammar rules follow New Irish Grammar (the Christian
Brothers, 1994); the rules here have been revised to follow An Caighdeán
Oifigiúil (2017), and most notes explain the rule behind them. The word list is extended with the
[Irish National Morphology Database](https://github.com/michmech/BuNaMo)
(BuNaMo, © Foras na Gaeilge).

Not affiliated with or endorsed by Kevin P. Scannell, Foras na Gaeilge or the
Houses of the Oireachtas.

## Android app

`irish.grammar` is an Android app (in `android/`) that wraps the same checker in a thin Kotlin
shell, with no internet permission. Besides the full checker, it opens as a sheet over other apps:
select Irish text and choose Irish Grammar from the menu (or use Share, or open a text file with
it), apply a fix, and press Replace to put the corrected text back. It is in Google Play closed
testing, so it is pre-release and not yet generally available; the app's About screen links to the
tagged source of each release (`android-v<version>`), as the GPL requires.

## Feedback

If it flags something that is correct, or misses a mistake, please
[open an issue](https://github.com/liamosaur/irish-grammar-checker/issues).

## Running it locally

Needs Node.js 22.18 or later.

```sh
npm install
npm run dev       # local development server
npm test          # tests, including comparison with recorded output of the original Perl engine
npm run build     # static site in dist/
```

For the app: `cd android && ./gradlew assembleDebug` (JDK 17 and the Android SDK; Gradle builds
the site in app mode into the APK's assets).

The built site is plain static files, so it can be hosted anywhere. It is
deployed on Cloudflare Workers as static assets (build command `npm run build`,
deploy command `npx wrangler deploy`, configured in `wrangler.jsonc`), with
Cloudflare Web Analytics for a cookieless visit count (the app has none).

| Branch | Site |
|---|---|
| `main` | [grammar.irish](https://grammar.irish) (production) |
| `caighdean-rules` | caighdean-rules.grammar.irish: work in progress, merged into `main` to publish |
| `gramadoir` | [gramadoir.grammar.irish](https://gramadoir.grammar.irish): the plain port, with An Gramadóir's own rules |

Branches other than `main` are Cloudflare Worker Previews (`npx wrangler preview`),
each served at `<branch>.grammar.irish`.

## Layout

| | |
|---|---|
| `src/` | the checker itself, ported from the Perl `Lingua::GA::Gramadoir` |
| `web/` | the website (and the app's page); interface text is in `web/strings/en.ts` |
| `android/` | the Android app: a Kotlin shell around the site built in app mode |
| `data/` | the rules and word lists, generated from the original sources |
| `grammar/` | the grammar rules (our modified copies of the original rule files), the messages and reasons shown with them, and our word-list and prefix corrections |
| `tools/` | scripts that build `data/` and compare with the Perl engine (see [tools/README.md](tools/README.md)) |
| `test/` | tests |

## Licence

An Gramadóir is © 2003-2007 Kevin P. Scannell, released under the GNU GPL
(version 2 or later) and, for the Irish data and the Perl module, under the same
terms as Perl. This port is a derivative work, licensed under the
**GNU General Public License, version 2 or (at your option) any later version**
([COPYING](COPYING)).

The data derived from BuNaMo is kept in separate files, `data/bunamo-overlay.json`
and `data/forms.json`, licensed under the **Open Database License 1.0**
([LICENSE-ODbL.txt](LICENSE-ODbL.txt)). The site build merges the overlay into
the word list in advance, so the built site's word-list file is under both
licences. See [NOTICE.md](NOTICE.md) for details.

