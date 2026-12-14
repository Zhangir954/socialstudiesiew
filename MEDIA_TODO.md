# Media to do

Items Claude could not download or finish. Until each one is done, the game shows a plain "MEDIA MISSING" box in its place.
When you add a file, save it at the target path, then set `"pending": false` on the item in the round JSON (or ask Claude to do it).

## Blocked downloads (a person must do these)

| # | What | Where to get it | Save as / put where | Why it is blocked |
|---|------|-----------------|---------------------|-------------------|
| 1 | Nehru, "The Difficulties of an Advancing Economy", 20 Nov 1957: copy an excerpt of about 150 words | https://nehruarchive.in/documents/the-difficulties-of-an-advancing-economy-20-november-1957-2qnjg | `content/rounds/round1.json`, item `r1-india-nehru`, field `excerpt` | The site shows a "Verify you are human" check. Claude does not complete those. |
| 2 | Nehru, "To Chief Ministers: International Affairs", 8 Jun 1960: excerpt (look for the U-2 or the Paris summit) | https://nehruarchive.in/documents/to-chief-ministers-international-affairs-8-june-1960-gpp81 | `round2.json`, item `r2-india-nehru` | Same check. |
| 3 | Nehru, "To the Non-Aligned Conference" (Belgrade): excerpt, and check the date on the page | https://nehruarchive.in/documents/to-the-non-aligned-conference-2-september-1961-yywoq | `round3.json`, item `r3-india-nehru` | Same check. |
| 4 | Nehru, "In New Delhi: Public Meeting", 11 Nov 1962: excerpt (links Cuba and the Chinese attack) | https://nehruarchive.in/documents/in-new-delhi-public-meeting-11-november-1962-536yq | `round4.json`, item `r4-india-nehru` | Same check. |
| 5 | *Indian Daily Mail*, 21 Nov 1955, p. 1, "Soviet Will Help India Develop A-Energy": page image plus excerpt | https://eresources.nlb.gov.sg/newspapers/digitised/article/indiandailymail19551121-1.2.2 | `media/india/briefing-indian-daily-mail-1955-11-21.jpg`; excerpt into `content/briefing.json`, item `b-idm-1955` | The site asks you to click "I Agree" to its terms. Accepting terms is your decision. |
| 6 | *Chicago Daily Sun-Times*, 5 Oct 1957, front page (your scan) | the group's file | `media/usa/r1-suntimes.png` | You said you would provide it. Then check the retyped headline "Russia Launches Earth Satellite" against it. |
| 7 | *Springfield Republican*, 8 May 1960, front page (your image) | the group's file | `media/usa/r2-springfield-republican.jpg` | You said you would provide it. Add a short excerpt (headline and first lines) retyped from the image. |
| 8 | *Pravda* front pages, 24–27 Oct 1962 (your images from the sale listing) | the group's files | `media/ussr/r4-pravda-1962-10-24.jpg` (add more if you have them) | You have them. Cite as *Pravda*, date, p. 1, not the shop. |
| 9 | *Neues Deutschland*, 14 Aug 1961, p. 1, original scan | https://zefys.staatsbibliothek-berlin.de/ (go to the Neues Deutschland archive, 14.08.1961) | `media/ussr/r3-neues-deutschland-1961-08-14.jpg` | Not tried yet. ZEFYS may ask for terms or a login. The English text excerpt already works without it. |

## Work still needed on files that are already here

| # | File | What to do |
|---|------|------------|
| 10 | Sputnik newsreel transcript (the clip is held in `private/held-media/`, see Rights decisions) | **Check the draft transcript.** No transcript exists online. A machine draft (Whisper base.en, run offline) is now in `round1.json`, item `r1-usa-newsreel`, field `transcript`, marked DRAFT. Listen, fix the words, replace each [unclear], and then delete the "DRAFT" `transcriptNote`. |
| 11 | `media/usa/r4-jfk-address-22oct1962.mp3` (0:00–0:44) | Listen to the end. It should stop right after "...I directed that our surveillance be stepped up." If it cuts a word, move the end point. |

## Rights decisions (15 Dec 2026)

The group decided: "still plus archive link". These three files are **not published**. They were moved to `private/held-media/`, which is gitignored and never built into the site. The game shows a link to each archive's own copy instead.

| Item | Rights problem | What the game shows now |
|------|----------------|-------------------------|
| Universal Newsreel, Sputnik (R1 USA, `r1-usa-newsreel`) | National Archives: "Restricted - Possibly" (copyright, Universal) | A still frame (`media/usa/r1-sputnik-newsreel-poster.jpg`), a "Watch the newsreel at the National Archives" link, the release-sheet excerpt, and the draft transcript. |
| Zabaluev poster (R1 India, `r1-india-poster`) | Rights contact: library of the Ukrainian Evangelical Theological Seminary | The catalogue description, our own Summary of the image, and a link to Calisphere. No image. |
| Koretsky poster (R4 USSR, `r4-ussr-koretsky`) | "In Copyright, rights-holder unlocatable" (InC-RUU) | Our own Summary of the image and a link to Princeton University Library. No image. |

Note: the newsreel still is a frame of the same film, so the same rights question applies to it. The group chose to show it. If that changes, delete the `still` line from the item's `external` field in `round1.json`, and the card shows only the link.

To show a file again (for example, if a rights holder gives permission): move it back to its old path in `media/`, put back `"file": "<path>"` on the item, and remove the item's `external` field.

## Done (for reference)

- `media/usa/r1-sputnik-newsreel-poster.jpg` (still frame): National Archives, NAID 234274129. The clip itself is held back (see Rights decisions).
- `media/usa/r2-nasa-press-release-p1.jpg`: Eisenhower Library, NAID 12009392 (page 1 of the PDF).
- `media/usa/r2-classified-cover-plan.jpg`: Eisenhower Library, NAID 594364.
- `media/usa/r3-classified-clandestine-action-1961.jpg`: National Archives, NAID 6035203 (page 1 of 7).
- `media/usa/r4-jfk-address-22oct1962.mp3`: JFK Library, JFKWHA-142-001.
- `media/ussr/r2-u2-wreckage-photo.jpg`: National Archives, NAID 594267.
- `media/ussr/r2-soviet-note-10may1960-p1.jpg`: Eisenhower Library, NAID 594523 (page 1 of 3).
- `media/india/briefing-michigan-state-news-1958-07-17.jpg`: MSU Libraries (crop of page 2).

All files are under 5 MB; the only video is 48 seconds.

## Citations still missing a URL

Rule 1 needs a URL for every media file. Items 6, 7 and 8 (Sun-Times, Springfield Republican, Pravda) are your own images, so their citations have no URL yet. Add a library or archive copy if you find one (for example a newspaper database your school library has). Otherwise write "print copy held by the group" and tell your teacher.
