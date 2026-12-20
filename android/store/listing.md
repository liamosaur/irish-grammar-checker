# Google Play: listing and Console answers (irish.grammar)

Status: **unreviewed** (drafted by Claude, 2026-12-20). The English text is for Liam to review; the
Irish listing is Liam's to write. Graphics: `icon-512.png`, `feature-1024x500.png` (rendered from
`icon.html` and `feature.html` with headless Chrome).

## Store listing

**App name** (30 characters at most): Irish Grammar Checker

**Short description** (80 at most; this is 73):
Check Irish text for grammar mistakes, and see the rule behind each note.

**Full description** (4,000 at most; this is 1737):

> Irish Grammar Checker finds grammar mistakes in Irish text and explains them. It follows An Caighdeán Oifigiúil (2017), the official standard, and cites the section of the standard behind a note where one applies.
>
> Check text where you write it
> Select Irish text in another app and choose Irish Grammar from the menu. The checker opens over that app with your text already checked. Tap a suggestion to apply it, then press Replace to put the corrected text back where it came from. You can also share text with the app, open a text file with it, or type and paste into the app itself.
>
> What it checks
> • Initial mutations: lenition (séimhiú) and eclipsis (urú) after the article, prepositions, possessives, numbers and more
> • The article, gender and the genitive case
> • Numbers and the nouns that follow them
> • Verb forms and the particles before them
> • Spelling, with suggestions from the app's dictionary
>
> Learn as you go
> Each fix applies one rule at a time, so you can see what changed and why. The notes explain the grammar behind them rather than only correcting the text.
>
> Private and offline
> Your text never leaves your phone. The app works offline and has no permission to use the internet. No account, no ads, no tracking.
>
> Good to know
> The checker follows a long list of written grammar rules. It can miss mistakes and sometimes flags text that is correct, so treat its notes as suggestions. It does not use generative AI.
>
> Free and open source
> Irish Grammar Checker is based on An Gramadóir by Kevin P. Scannell. Its word list includes information from the Irish National Morphology Database (BuNaMo), © Foras na Gaeilge. The app is free software under the GNU General Public License: github.com/liamosaur/irish-grammar-checker

Where the selection entry appears depends on the other app: Chrome, Gmail, WhatsApp and Messages
show it (tested on a Pixel 9); apps that list no outside apps in their menus (Keep) don't, and there
Share works. The description says "another app", not "any app", for that reason.

**Category:** Education (or Books & Reference). **Tags:** language, grammar, dictionary.
**Contact:** an email address is required by Play and shown publicly: Liam's choice.
**Privacy policy:** https://grammar.irish/privacy (`web/public/privacy.html`; Cloudflare serves it without `.html`; live since 2026-12-20).

**Screenshots:** `screenshot-1.png` (the sheet over Chrome, with the notes on Liam's passage *Ta me i mo conai in Paris*) and `screenshot-2.png` (after three suggestions are applied: the lenition note that follows, and *Páras*), 1080x2160. Phone, at least 2. Play allows at most 2:1, so the Pixel 9's 1080x2424 captures
must be cropped (e.g. to 1080x2160). Suggested: the sheet over another app with notes; a note with
its "Why"; the full app.

## App content (Console answers)

- **Privacy policy:** the URL above.
- **Ads:** no ads.
- **App access:** all functionality is available without special access (no login).
- **Content rating** (IARC questionnaire): category *Reference, News, or Educational*; no violence,
  sexuality, language, controlled substances or gambling; no user-generated content shared between
  users; no location sharing; no purchases. Expected rating: Everyone / PEGI 3.
- **Target audience:** Liam's choice. Including under-13s brings the Families policy (no issue for an
  app that collects nothing, but more questions); 13+ is simpler.
- **News app:** no. **Government app:** no. **Financial features:** none. **Health:** none.
- **Data safety:**
  - Does the app collect or share any of the required user data types? **No.**
  - (The text the user checks is processed only on the device and never leaves it; the app has no
    internet permission.)
  - Is all data encrypted in transit? Not applicable (no data is transmitted).
  - Account deletion: not applicable (no accounts).

## Release steps

**Status (2026-12-20):** 1.0.1 (versionCode 2, tag `android-v1.0.1`) published to the closed testing
track (alpha), awaiting Google's review. Testers' opt-in link:
https://play.google.com/apps/testing/irish.grammar


1. Upload key: `C:\Android\keys\grammar-upload.keystore` (alias `upload`), passwords in the global
   `~/.gradle/gradle.properties` (`GRAMMAR_UPLOAD_*`). Enrol in Play App Signing (Google holds the
   app signing key; this key only uploads). Keep backups of both files.
2. Build: `cd android && ./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab`.
3. Tag the source: `git tag android-v<versionName>` on the commit built, and push the tag: the app's
   About links to it (GPL source).
4. Each new release: raise `versionCode` (and `versionName`) in `app/build.gradle.kts`.
5. A personal developer account created after 13 November 2023 must run a closed test with at least
   12 testers opted in for 14 days before production access (Play Console Help, answer 14151465).
