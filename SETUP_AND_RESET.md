# Setup and reset: running the game with another class

This page is for a teacher who runs the Cold War Media Game without the three students who built it. The facilitators' full script is in `FACILITATOR_GUIDE.md`. This page covers what to prepare and how to start a fresh game.

## What you need

- **The website address** (GitHub Pages), for example `https://<github-user>.github.io/<repository-name>/`. Ask the group for it, or see `README.md`, "Deploy".
- **The file `private/codewords.json`.** It is not in the repository on purpose: it holds the plain code words that the moles pass on. Ask the group for a copy and keep it off any shared drive the students can see. Without it the game still runs, but no Intercepted cables are sent, so Expose never works.
- **One Host computer** connected to the projector. A laptop with a 1366 × 768 screen or larger, running Chrome, Edge or Firefox.
- **Three laptops** to act as team command terminals: USA, USSR and India.
- **One device per student**: a phone, tablet or laptop with a browser.
- **A printer**, for the code slips and team PINs.
- **Two 50-minute classes on consecutive days**, for 14 students: USA 5, USSR 5, India 4.

The game is built for exactly 14 players. With fewer students, the extra codes stay unused. Before Day 1, make sure neither mole is an absent student; the Setup dialog lets you change who the mole is. With more students, pair the extra students up on one device.

## Before Day 1 (about 20 minutes, the day before)

1. On the Host computer, open the website and choose **Host**, then **Create game**. Write down the 4-letter room code.
2. Turn the projector off. Click **Setup and codes**:
   - Write down the **Host key**: 6 characters. You need it to resume the game from another computer.
   - Under "Code words file", choose `private/codewords.json`. The message should say "6 code words match the content".
   - The table shows each personal code, its team and job, and who the mole is. Change jobs or moles if you like. There is one mole on USA and one on USSR, and India has none.
   - Under "Sabotage goals", each mole has two goals picked at random. Change them if you like.
3. Click **Print slips, PINs and how-to**, then **Print**. You get three pages:
   - code slips: cut them apart, one per student;
   - team PINs: one card per command terminal;
   - a "How to run this" sheet.
4. Give each mole their slip privately, the same way as everyone else's. The mole's own phone shows their secret orders on the role card.
5. Close the browser tab if you like. The game stays saved in the database.

Keep the printed slips. A student who types their code on one device is locked to that device until you release it (see "Problems").

## Day 1 and Day 2

Follow `FACILITATOR_GUIDE.md`. The short version:

- **Day 1:** Students join. Opening briefing, Round 1 (tutorial), Round 2.
- **Day 2:** On the Host computer, open the site, choose Host, and type the room code. If it asks for one, type the Host key, then click **Resume game**. Students open the site on the **same device and browser** as Day 1, and the game reopens on its own. Then: Loyalty hearing, Round 3, Round 4, Debrief.

The Host's **Next phase ▶** button always says what it will do. Nothing moves on until you press it, and the countdown only shows time: it does not move on by itself.

## Reset: "New game"

To run the game with another class, start a new game. Nothing needs deleting.

1. On the Host, click **New game** and confirm. That computer leaves the old room; the old room stays in the database but nobody uses it.
2. Choose **Host**, then **Create game**. You get a new room code, new personal codes, new PINs and new moles.
3. Load `private/codewords.json` again and print new slips. Old slips do not work in the new room.

The code words are the same in every game, because the round content is fixed. A student who played before may remember them. If that matters, see `README.md`, "Changing the game", which explains how to change a code word and its hash.

## Problems

| Problem | Fix |
|---|---|
| A student's device died, or they want to switch devices | Host, then **Setup and codes**, then **Release** next to their code. They type the same code on the new device. |
| A student says "Not allowed. Check the code" | Check the room code and the 3 letters at the end of their personal code. If they joined earlier on another device or browser, release the code (above). |
| A command terminal died | Another teammate's laptop joins as **Team command terminal** with the team PIN; it takes over at once. Or the Host enters the decision with **Manual mode**. |
| The Host computer died | On any other computer: open the site, choose Host, type the room code and the Host key, then **Resume game**. It takes control by itself within about 20 seconds. If the old Host window is still open somewhere, click **Take over**. |
| Two Host windows are open | Only one controls the game. The other shows "READ-ONLY" and a **Take over** button. |
| The countdown is not right on one phone | It uses the server's time, so a wrong phone clock does not matter. Ask the student to refresh the page. |
| The school Wi-Fi drops for a minute | Phones reconnect by themselves and catch up. Anything a student sent while offline is sent when the connection returns, as long as they do not refresh while offline: a refresh loses what was not yet sent. Typed text is always kept. |
| Students are too slow or too fast | Use **Pause** and **+1 minute**. To change the phase lengths for good, edit `phaseMinutes` in `content/rules.json`. |

## Clearing old games (optional)

Old rooms do no harm. They are small, and the free Firebase plan allows 1 GB of storage. To remove them, open the Firebase console, then Realtime Database, then Data, and delete the room under `games/`. This cannot be undone, so only delete rooms nobody is using.
