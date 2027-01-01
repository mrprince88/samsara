# Working on Samsara

How to build the app, what it connects to, and how it's put together. If you only want to use it, the [front page](../README.md) is all you need.

## Build it

You need Node 22.13 or later, JDK 17, and Android SDK platform 37 with NDK 28.2.13676358.

```bash
npm install
```

```bash
npm start
```

```bash
npm run android
```

For a release APK that runs on current phones:

```bash
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

A release is signed with the key named in `~/samsara-signing/signing.properties`, or in the file `SAMSARA_SIGNING` points at:

```properties
storeFile=release.p12
storePassword=…
keyAlias=…
```

Without that file it's signed with React Native's shared debug key, which is fine for trying it out. Android only updates an app with one signed by the same key, so keep a copy of yours somewhere safe, and out of the repository.

Before you send a change:

```bash
npm test && npm run typecheck && npm run lint
```

Some things are tested in Kotlin, such as what counts as a word and how much may be unpacked: `./gradlew :app:testDebugUnitTest`, from `android`.

Two things keep the app small, and both can surprise you:

- `metro.config.js` leaves out parts of libraries that nothing here calls. To use one of those, take its line away first. The tests don't notice, as only the app is built that way.
- `scripts/patterns.js` keeps patterns such as `/\p{L}+/u` as they're written. Otherwise the build spells out every letter there is, each time.

## What it talks to

| What                                                              | Where it comes from                               |
| ----------------------------------------------------------------- | ------------------------------------------------- |
| Books, search, covers                                             | archive.org                                       |
| The rest of a subject, once you've scrolled past the chosen books | archive.org                                       |
| What a book with no description is about                          | openlibrary.org, asked by the book's number there |
| What people open most, for the home pages                         | archive.org, every two days                       |
| The list of articles                                              | `articlesApi` in `src/config.ts`, once a day      |
| The curated lists                                                 | `/lists` of the same server, once a day           |
| Posters and covers on the curated lists                           | The websites the lists link to                    |
| The text and pictures of an article                               | Its publisher's website                           |
| An article whose website is gone                                  | web.archive.org                                   |
| Accounts and sync                                                 | Your own Firebase project; off until you add one  |
| Book summaries                                                    | OpenAI, with your own key; off until you add one  |

The books of each subject are chosen by hand, as "title; author", in `scripts/home/genres.json`. `node scripts/home/genres.mjs` finds the scan and the LibriVox recording of each that most people open, and writes them to `src/data/genres.json`, which comes with the app. That's why a subject opens at once, and without a connection.

The home pages draw on two lists:

- **The app's own,** in `src/data/home.json`, so there's plenty to choose from at the first start and without a connection. To change it, edit `scripts/home/sections.json` and run `node scripts/home/build.mjs`, which looks up the titles at archive.org.
- **archive.org's own,** which is what people there open most, in its order: its books, those of Project Gutenberg, and LibriVox's recordings, with LibriVox's newest beside them. They're asked for every two days and kept on the phone: `POPULAR` and `NEWEST` in `src/data/query.ts` say which books count. They join the end of the page while you're on it, and go first from the next start on. If the archive can't be reached, the pages stay as they are. Anyone can add books to the archive, so what's popular there isn't always free of copyright.

The archive's order changes slowly, and there are weeks when it doesn't count at all: nothing was counted after 18 November 2026. So the pages don't rely on it. Every day each list begins a little further on (`src/state/turn.ts`), and the front of both pages is made of other books than the day before. Each new install begins at another place in the lists. The next covers are fetched ahead, so it's all there at the first start, also without a connection. If many of them can't be had, the next books come a day later all the same.

**What isn't for everyone** is told in `src/data/mappers.ts` by a book's title, and by the archive, which is asked beside every list and every search which of the books are marked or filed as such (`UNSUITABLE_QUERY` in `src/data/archive.ts`). Explicit books never reach the front pages. Safe mode leaves them out of everything, along with handbooks and nude photography (`isSafe`). Titles that offer sexual pictures of children are never let in, whatever anyone has chosen (`isForbidden`). All of it goes by what uploaders say of their books, so it can't catch everything.

The shelves of radio shows, of Hindi and of comics are chosen by hand too, in `scripts/home/radio.json`, `hindi.json`, `hindiBooks.json` and `comics.json`. The script beside each looks everything up at archive.org and writes what comes with the app: the lists to `src/data`, and the episodes of every show to `android/app/src/main/assets/episodes`. Every two days the app asks archive.org which of them people open most, along with new Hindi titles (`WEEKLY` in `src/data/query.ts`). It asks for thirty at a time, as the archive refuses a longer question. The shelves begin further on every day too. Children's stories are left out.

A search asks archive.org for books and for recordings at once (`src/state/search.ts`). What's suggested while you type comes from the lists on the phone first, so it's there at once, and also without a connection (`src/data/suggest.ts`). The archive's own order is by how much is opened, so the app sorts what it gets: the book that was meant, others by the same author, then the rest (`src/data/found.ts`). Editions of one book are one entry. Names that are spelled in several ways, such as Dostoevsky, are in `src/data/spellings.ts`. Music, podcasts and talks aren't audiobooks, and are kept behind a button.

Most Hindi books have their titles in English letters at archive.org. A search in Hindi letters asks for the ways people spell those words in English ones as well (`src/data/letters.ts`), among books in Hindi and those that don't say.

To turn on accounts, fill in `src/config.local.json`. Don't commit your keys.

```json
{
  "firebase": { "apiKey": "…", "projectId": "…" },
  "openAiKey": null
}
```

The Firebase project needs email and anonymous sign-in switched on, and Firestore rules that let people reach only what's under their own `readers/{uid}`, and read `notices` and `summaries`.

The app shows books in English and Hindi only. `withoutOtherLanguages` in `src/data/query.ts` is added to every question to the archive, and `looksForeign` drops what isn't marked but has a title in another script. To add a language, add it to `OURS` there.

Which recording was read from which text comes with the app too, in `src/data/pairs.json`. `node --experimental-transform-types scripts/both/pairs.mjs` writes it: LibriVox says which of Project Gutenberg's books was read, and a pair only counts if the app can lay the chapters of both side by side. Run it again after changing the recordings in `genres.json` or `home.json`. It downloads some 500 books, so give it a folder to keep them in if you'll run it more than once. Gradle doesn't notice when only a JSON file has changed: delete `android/app/build/generated/assets/react` before you build.

## How it's built

React Native 0.89 with the new architecture, TypeScript, and Kotlin for the parts that have to be native.

- `App.tsx`, `src/nav`: screens and links between them
- `src/screens`, `src/ui`: what you see
- `src/state`: player, downloads, account, preferences
- `src/data`: archive.org, the database, the home pages' lists, reading EPUBs and plain text
- `src/native`: the interfaces to the Kotlin in `android/app/src/main/java`, which holds the player service, the downloader, the page view and the moving books at the top of the home pages

### The books at the top

`front/GlideView` takes the swipe and says where the books are: close behind the finger, and after that slowing down evenly to the next stop, without ever passing it. `front/FanView` draws them there in one go. The front book turns aside as on a wheel until it's next to the one behind it. Then that one comes to the front and the other slides in behind it, so every book stays whole and in sight, and none has to jump. The titles and the light follow the same number.

### Reading

- **EPUB:** the file is unpacked as it arrives, parsed in `src/data/epub.ts`, and drawn as the app's own text. It's kept, so it opens at once the next time. One of Project Gutenberg's that's over a megabyte is read from its web page instead, which is the same book paragraph for paragraph and sends its pictures one at a time. A download is still the EPUB.
- **Which way an EPUB scrolls** is the reader's choice. Vertical is one long list. Horizontal turns pages: `src/ui/PageTurner.tsx` lays a chapter out where nobody sees it, `src/data/leaves.ts` divides it between lines, and only the page in front and its two neighbours are drawn. With a screen reader on it's always vertical.
- **Scanned books:** the archive stores every page as a picture. `src/data/scans.ts` gets the list, and the Kotlin in `pdf/` fetches the pages around the one you're on: a small version first, as the archive takes many seconds over a large one, then the page at the size of the screen, and sharper parts of it when you zoom in. The archive keeps every book on two servers, and each is asked for half the pages. Up to 250 MB of pages are kept.
- **Comics:** many are at the archive as a whole series in one upload, with a set of pages for each issue. `src/data/issues.ts` tells from the names of the sets which issue is which, and to the reader each is a book of its own (`detailOfIssue`). What's kept of a book goes by `keyOf`, which is different for every issue. A few uploads have pages but no list of them. For those, `lookIntoFile` in `src/data/scans.ts` lists the file the pages are in. Behind the chosen comics come the archive's most opened ones. `src/data/comicsLeftOut.ts` says what isn't among them: explicit comics, and manga, as explicit manga seldom says what it is. So manga is chosen by hand, in `scripts/home/comics.json`. There `manga` says whether its parts are volumes or chapters, and `only` which sets of pages to use where an upload has the same volumes twice.
- **New series join the comics by themselves:** every two days `src/data/newSeries.ts` asks the archive for series that were uploaded after those were chosen (`newSeriesQuery`). It opens up to twelve a time, each only once, and keeps those with three issues or more. Series the app has already are passed over, and so is what `comicsLeftOut.ts` names. New manga joins only if it's one of the series in `src/data/knownManga.ts`: add a name there to let another one in.
- **The words of a scan** are in two small files the archive has for most books, one with the text and one that says where each page begins. Without them there's one that's many megabytes, so the ten pages around the reader are asked for one by one, and the rest joins in when it's there. `src/data/scanText.ts` puts it all together and leaves out page numbers and running heads. It makes parts of ten pages each for the player, as nobody knows where the chapters of a scan begin.
- **Downloaded PDFs** use the same page view. Their own words are used if they make sense. Some Hindi ones hold jumbled letters, and then the archive's words come along with the download.
- **Finding something in a book** happens on the phone, as the archive's own search inside scans no longer answers. `src/data/find.ts` goes through the paragraphs and takes no notice of capitals, accents and curly quotation marks. On the page of a scan, what was found is lit up from where the archive's text says the words are (`boxesOn` in `src/data/scans.ts`), or from the PDF itself with Android 15 and later. Whoever looks something up keeps their place: it only moves once they read on from there, and until then there's a way back.
- **Highlights** are in the table `highlights`: from which letter of which paragraph to which, and the words themselves. If a text changes, `settle` in `src/data/highlights.ts` looks for the words nearby. The colour is drawn behind the letters by `page/Washes.kt`.
- **Choosing words** happens in Kotlin alone (`page/SelectView.kt`), as a handle that waits for JavaScript lags behind the finger. The view stands around the pages, finds out how Android laid out the text in them, and says what was chosen once the finger lets go. What counts as a word is in `page/Words.kt`, in Hindi too, with tests in `android/app/src/test`. At the top and the bottom it scrolls on, or asks for the next page (`onTurn`).
- **Highlights as files:** `src/data/markdown.ts` writes them and `device/Folder.kt` saves them in a folder of the reader's choosing. One that's been changed there is only written over after asking.
- **Time left** is reckoned at about 230 words a minute, in `src/data/place.ts`.
- **Papers** are in `src/theme/papers.ts`. Light line drawings turn into light ink on a dark page; photographs, paintings and dense engravings stay as they are.
- **Lent-out books** open in archive.org's own reader, inside the app, because only that can check that someone has borrowed them. It tells the app which pages it shows (`src/data/onlineReader.ts`), so the place is kept and the last page completes the book. A book that has yet to be borrowed shows a few pages only, and those don't count. `src/ui/WebPage.tsx` keeps nothing but the archive inside the app, as people type their password there.
- **Coming back to the same line:** `useAtRest` in `src/ui/rest.ts` keeps the place once the page lies still, or when it's left before that. `landOn` in `src/ui/follow.ts` goes to a line and looks where it ended up, since a list doesn't know how high the lines above it are until it has drawn them.
- **Unpacking** stops at a size no real book has (`device/Limited.kt`), as anybody can upload a file to the archive.

A book's page shows how it begins. For about a hundred well-known books the words are in `src/data/openings.json`, taken from Project Gutenberg's texts. For others they're looked for in the book itself, and shown only if the first chapter can be told apart from what comes before it.

### Listening

- **The player** is a Media3 service in Kotlin (`player/`), so it plays on without the app. `src/state/player.ts` holds what the screens know of it, and works out the position from the last snapshot instead of asking for it. It takes orders from the app itself and from Android, and from no other app (`onConnect`). Only the parts of Media3 that play sound are built in.
- **A downloaded copy** is used whenever there's one, also for what was lined up before it was downloaded: the player asks `copyOf` in `DownloadCenter.kt` each time it opens a file.
- **Earbuds that are taken out** pause whichever app was heard last. When the phone's voice reads aloud, that's the voice and not Samsara. So `player/Presence.kt` plays a sound nobody hears along with it.
- **From listening to reading, and back:** `src/data/both.ts` lays the chapters of a text next to the parts of its recording, by their names and by how long each would take to read out. Inside a chapter the place is reckoned from the letters, so it can be a few paragraphs off. If the chapters of the two can't be told to match, neither page offers the other.
- **Reading aloud** is for books and articles without a recording. `src/data/aloud.ts` turns a text into parts and paragraphs, and `player/VoicePlayer.kt` has the phone's own voice say them. To the rest of the app and to Android it's a player like any other, with the lock screen, the sleep timer and the speed. Times are reckoned until a paragraph has been said. The page follows along (`src/ui/follow.ts`) until someone scrolls away.
- **Voices** have no names on Android, only codes, so `src/data/voices.ts` gives them some that would suit anyone. The same voice has the same name on every phone with the same voices. The dial they're on (`src/ui/VoiceDial.tsx`) moves with `front/GlideView`, like the books at the top. The line above it is drawn from the sound itself (`player/Loudness.kt`).

### The curated lists

- **The lists** come from `/lists` of the same server as the articles, as one JSON array: what each entry is, its title, where it stands, its links and its picture. `src/state/lists.ts` asks for them once a day, and an unchanged list costs one empty answer. If the server has none, the app has no Watch tab and nothing else that needs them.
- **Free copies** of the books on them are looked for at the Internet Archive, eight at a time (`src/data/copies.ts`). Title and author both have to be the same, and a book that wasn't there is looked for again after a month. Comics are looked for too, in English only. Most of them name no author at the archive, so a short title only counts if the upload also says that it's a comic.
- **Nuvio:** films, shows and documentaries with an IMDb number open there (`nuvioLink` in `src/data/entryLook.ts`), if it's on the phone (`src/state/nuvio.ts`).
- **Books and comics that aren't free anywhere** have links that look for them in libraries, at Open Library and WorldCat (`librariesFor` in `src/data/entryLook.ts`).
- **Inside a list** everything is one wall, as on the Read page, with a button for each part over it (`src/ui/ListWall.tsx`). The lists of books are also there all together, and so are the comics (`src/screens/List.tsx`). Essays have no covers and stand in rows, and their parts on the Articles page have the signs of the article subjects (`src/ui/EssayTiles.tsx`).
- **Posters on the Watch page** are wider than the page shows them high. Many have a frame around them, or begin with a stretch of sky or fog. `device/Frame.kt` measures both once the picture is there, and `src/ui/posterFrame.ts` lays the poster so that its frame is out of sight and something can be seen.
- **What's bookmarked** on the lists stays on the phone, in a table of its own, so it outlives any change to them.

### Articles

- **The list** has a title, a line or two, a link and a picture for each article, and no text. `src/state/articles.ts` gets it once a day, and at four in the morning chooses eight that haven't been shown before, on as many subjects as it can. To use another list, set `articlesApi` in `src/config.local.json`.
- **The text** comes from the publisher's own page. `src/ui/PageReader.tsx` opens it out of sight, `scripts/page/page.js` runs inside it and hands over what it shows, and the app draws that as its own text. The page isn't asked for ads or trackers (`AD_HOSTS` in `src/data/page.ts`). A page nobody sees can't open other apps (`mayGoTo`) or download files, and its pictures aren't loaded. After a change to the script, `npm run page` writes it to `src/data/pageScripts.json`.
- **The reader only shows what the website shows everyone.** When a page asks its reader to subscribe or sign in, or cuts its text short, the article opens in the browser instead. Such notices can come late. A website that has the means for them in its page (`mayAsk`) gets a few seconds to show one before its text is taken; any other gives its text at once. Every page is watched for some seconds more, and only then is the text kept on the phone. A website that asked for a subscription the last time (`asksReaders`) has its text shown only then too, so that nothing is taken from someone who has begun to read. `AD_HOSTS` must never have a service in it that websites use for signing in or subscribing.
- **What was opened is kept for a week** (`keptText`), as the browser behind the page takes more memory than the rest of the app: its text, or that its website asked for a subscription. An article stays for as long as its text does, even if it's no longer listed, and the text of a bookmarked one stays for as long as the bookmark does. Its pictures are in the same place on disk as the covers, which holds 120 MB (`MainApplication.kt`).
- **Code** keeps its lines and what they're set in by (`src/data/code.ts`). The page is asked for it as it's seen, as websites mark its lines in many ways. It moves sideways under a finger instead of being broken, and it isn't read aloud.
- **A page that's gone,** or whose whole website is, is looked for at the Internet Archive, and the latest copy there is shown with its date (`src/data/pageCopy.ts`). One whose website stays silent, turns a reader away or asks for a subscription isn't.
- **Websites** open over the app in the browser chosen on the phone, with that browser's own settings (`device/Browser.kt`).
- **Pictures** are asked for in the size they're shown in, as some publishers' originals are 30 MB. An article without one has the drawing of its subject, which `scripts/subjects.py` makes.

### Bookmarks

- **There's one bookmark for everything** (`src/ui/BookmarkButton.tsx`). The archive's books and recordings, entries of the curated lists, and articles each keep theirs in a table of their own. `src/state/bookmarked.ts` puts them together, and knows which part of the app each belongs to.
- **It's always in the same place:** the button at the top of every home opens what belongs to the part that's open, and a shelf of the part, right under what someone has begun there, has the newest of it. Articles have a list of theirs beside the day's (`src/ui/Bookmarked.tsx`).

### What's completed

- **Everything can be marked as completed** with the tick beside its bookmark (`CompletedRound` in `src/ui/PageActions.tsx`), and nothing picks it again: not the day's picks, the front and the shelves of each home, the day's articles, nor any button that picks one (`src/data/completed.ts`). Lists, search and bookmarks go on showing it.
- **A book is done in all its editions.** A book on the curated lists and the archive's copies of it count as one, and so do books with the same title by the same author.
- **Reaching the end completes it too** (`src/state/finished.ts`), with a message that can undo it: the last lines of a book (before the terms that come with it) or an article, the last page of a scan or a comic, and the end of whatever plays, recorded or read aloud. Landing there from the contents or a search doesn't count. A scan may be left on the empty pages that come last, and a recording during its last 30 seconds.
- **A series of comics is completed when all of its issues have been read**, and a show when all of its episodes have been heard.
- **What someone took back isn't completed by itself again.** `notCompleted` in `kv` remembers that.
- **The player writes down what ended** (`saveFinished` in `PlayerStore.kt`), as the app may be closed by then. It asks for that when it opens and whenever something stops.

### Looks

- `src/theme/colors.ts` turns a cover into the light behind a page, its panels and its buttons. The cover gives the hue and strength; how light or dark each part is stays fixed, so text stays readable on any cover. Dark yellow looks like mud, so it becomes chestnut. Green only counts if at least a quarter of the cover is green, and even then it's muted to nearly grey.
- `src/theme/index.tsx` holds the type sizes. Use one of its kinds, and don't set sizes in a screen: that's how pages drift apart. Headings are in Bricolage Grotesque, all other text is in Figtree, and books open in Literata, which was made for reading on screens. All three come with the app, because phones that let people choose a typeface put it in place of Android's own. They're cut down to the weights and letters in use, and letters they don't have come from Android, so every script it supports works.
- `src/ui/dock.ts` says how much of the page the floating bars cover. Lists leave that much room at their end.

### How things move

- **There's one way of moving,** in `src/ui/motion.tsx`: one curve that never overshoots, and one time each for what opens, shuts and moves. Android's own part of it is in `res/anim` and `res/interpolator`. The files there have the names of react-native-screens' own and take their place, so look at them again after updating that.
- **What's pressed turns into what it opens, and back again.** A cover flies to its page (`src/ui/flight.tsx`), and so does an article's card. A book opens out of its cover (`src/ui/Pages.tsx`, `src/ui/Opening.tsx`), and the bar grows into the player (`src/ui/Rising.tsx`), also under a finger. Headings, tiles, rows, chips and buttons open the same way: wrap them in `Opener` (`src/ui/Opener.tsx`). Only the profile, the settings and what the bookmark in the header opens have nothing to come out of, and fade in.
- **Another tab, or what a search finds, isn't a page of its own.** `flyAway` and `flyHome` in `src/state/flight.ts` remember where it was opened from. Going back while it's still on its way waits until it has arrived.
- **The line under the parts of a home glides** from one to the next (`src/ui/PartNames.tsx`), and the search bar grows out of its button (`src/nav/Tabs.tsx`).
- **The cover on a book's page does what its main button does** (`useStart` in `src/ui/starting.ts`), and both show that it's on its way (`src/state/start.ts`).
- **All of it runs on the native side,** and holds still when the device is set to remove animations. Don't read a place on the screen from a view that's being animated: measure a plain one around it. Never let a view change between an animated value and a plain one either: Android keeps the last animated one.

### Rules worth keeping

- Text has a contrast of at least 4.5:1, and the edges of controls at least 3:1. `__tests__/contrast.test.ts` checks both themes with thousands of pairs of cover colours, and `__tests__/reading.test.ts` checks every paper.
- Everything you can press responds across at least 48 × 48, if need be with `hitSlop`.
- With a screen reader on, the bars stand above and below the page instead of floating over it, so that things are read in the order they're seen.
- Colour never carries a meaning alone: a tick, a mark or words go with it.
- Anything with a fixed height multiplies its text's share by `fontScale` from `useLayout()`. Check new screens with the device's text size at 200%.
- A phone held sideways is wide but very low. `useLayout()` says so with `lying`: the bar at the bottom gets lower then, and the player puts its cover beside the buttons.
