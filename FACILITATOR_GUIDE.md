# Facilitator guide

For the three facilitators. Two classes of 50 minutes on consecutive days, 14 students: USA 5, USSR 5, India 4.

Every phase length below comes from `phaseMinutes` in `content/rules.json`. If you change that file, change this script too. Times marked **(assumption)** are not set by the spec or the rules file; they are suggestions for the group to confirm.

## The three roles

### Zhangir: Host

Runs the Host computer on the projector.

- Creates the game and does the setup the day before (see "Before Day 1").
- Presses **Next phase ▶**. The game never moves on by itself: the countdown only shows time. Read the one-line description under the button before pressing.
- Uses **Pause** and **+1 minute** when a phase needs more time.
- In Results, shows the scores first, then presses **What really happened ▶**.
- Keeps **Hide facilitator panels** ticked whenever the projector is on, so the event log is not shown to students.
- Blanks the projector (the projector's Blank or AV Mute button) before anyone opens **Setup and codes**, **Manual mode** or **Mole scoring**. Those windows show secrets.

### Sauat: Station Chief

Handles intelligence and anything technical. Sauat works at the Host computer next to Zhangir: a second Host window elsewhere is read-only and cannot see the log.

- **Intelligence log.** Watches the Host event log for these lines:
  - "Cable: the USA code word reached the USSR";
  - Expose results;
  - "Code word check … No cable": a mole typed the word wrongly. Nothing to do; the cable simply is not sent.

  Keeps a paper tally of each mole's sabotage goals: wrong audience, Lie, Film twice, Enemy Image in Round 3. **Mole scoring** on the Host suggests ticks from the Decision Orders, but check them yourself. **(assumption: the spec says "facilitators tick these"; this guide gives the job to Sauat.)**
- **Devices that won't connect.**
  - Wrong code: check the room code and the 3 letters at the end of the personal code.
  - New device or browser: **Setup and codes**, then **Release** next to the code, then the student types the code again.
  - A terminal on a new laptop: it joins as **Team command terminal** with the team PIN and takes over at once.
- **Manual mode.** If a team's terminal dies during Decide or India responds and there is no spare laptop, ask the team what they decided. Then open **Manual mode**, pick the team, and enter it. The log records that the Host entered it.

### Nuraiym: News Anchor

The voice of the game. Leads the debrief.

- Reads the opening briefing aloud.
- Reads each **News flash** aloud as it comes up.
- Reads the **What really happened** card aloud in each Results phase.
- During Decide, walks between the teams and reminds them that only the command terminal sends the order.
- Leads the whole **Debrief** (Day 2) and asks the three questions.

## Before Day 1 (the day before, about 20 minutes)

Do everything in `SETUP_AND_RESET.md`, "Before Day 1":

1. Create the game.
2. Write down the room code and the **Host key**.
3. Load `private/codewords.json`; the message should say 6 code words match.
4. Check the jobs, the moles and the sabotage goals.
5. Print the slips, PINs and how-to.

Then:

- Test the school Wi-Fi with one phone: join as a spare code and check that the roster dot turns green. Afterwards, **Release** that code.
- Charge the Host laptop and the three terminal laptops.
- Decide which laptop is each team's command terminal, if the students are not choosing on the day.

## Day 1 (50 minutes)

| Time | Phase | Minutes | Zhangir (Host) | Sauat (Station Chief) | Nuraiym (News Anchor) |
|---|---|---|---|---|---|
| 0:00 | Lobby: students join **(assumption: 8 min)** | 8 | Projector on, Lobby showing the room code and QR. Watch the roster. | Hand out the code slips, the moles' with the rest. Give each terminal its PIN card. Fix devices that won't join. | Explain the question and the three teams. Tell everyone to keep their slip and use the same device tomorrow. |
| 0:08 | Opening briefing **(assumption: 5 min, `briefing` in rules.json)** | 5 | Check every roster dot is green, then **Next phase**. | Last stragglers. | Read the opening briefing aloud. Tell everyone to tap **Role card**, then **Show personal orders**, read it and hide it again. |
| 0:13 | **Round 1: Sputnik** (tutorial, 12 min, no Report step, no Lie, no Classified file) | | | | |
| 0:13 | News flash | 1 | **Next phase**. | — | Read the bulletin. |
| 0:14 | Investigate | 4 | — | Help anyone stuck in the Archive. | "Read the sources, answer the question." |
| 0:18 | Decide | 3 | — | Watch for "Decision Orders: USA ✔ USSR ✔". | Explain **Propose**, **Vote**, and that only the terminal sends. |
| 0:21 | India responds | 2 | — | Help the India terminal find Scoring Card and Aid Offers. | Explain India's choices to the class. |
| 0:23 | Results | 2 | Scores, then **What really happened ▶**. | Note the Sputnik shock (+3 USA Budget). | Read the card aloud. |
| 0:25 | **Round 2: U-2 incident** (18 min) | | | | |
| 0:25 | News flash | 1 | **Next phase**. | — | Read the bulletin. |
| 0:26 | Investigate | 6 | — | Watch the log. | "Classified files are open for USA and USSR." |
| 0:32 | Report | 1 | Watch "Reports in: n/14". Use **+1 minute** if needed. | — | "Everyone fills in the Report screen, then Submit." |
| 0:33 | Decide | 4 | — | Watch for "Cable:" lines and Expose. | Walk between teams. |
| 0:37 | India responds | 3 | — | — | — |
| 0:40 | Results | 3 | Scores, then **What really happened ▶**. **Leave the game on Round 2 Results.** | — | Read the card aloud. |
| 0:43 | Wrap-up **(assumption: 7 min spare)** | 7 | Close the Host window or leave it; the game is saved. | Update the mole tally. | "Tomorrow starts with the Loyalty hearing: think about who on your team is the mole. Same device, same browser." |

Day 1 uses 43 minutes of game, leaving 7 minutes for late starts and questions.

## Day 2 (50 minutes)

The rules give Day 2 52 minutes of game: hearing 3, Round 3 18, Round 4 18, and debrief 10 (the spec says "at least 10"). That is 2 minutes more than the class, before anyone has rejoined. This script **(assumption)** shortens Results in Rounds 3 and 4 from 3 minutes to 2. The Host does this by pressing **Next phase** early; the rules file does not change. The group should confirm this, or decide what else to shorten.

| Time | Phase | Minutes | Zhangir (Host) | Sauat (Station Chief) | Nuraiym (News Anchor) |
|---|---|---|---|---|---|
| 0:00 | Rejoin **(assumption: 2 min)** | 2 | On the Host computer, open the site, choose Host, type the room code and Host key, **Resume game**. It shows Round 2 Results. | Fix devices: anyone on a new device or browser needs **Release**. | "Open the site on the same device as yesterday. It should go straight to the game." |
| 0:02 | **Loyalty hearing** | 3 | **Next phase**. Watch "Hearing votes: USA n, USSR n". | — | Explain: each USA and USSR player votes for the mole. Most votes is accused; a tie means nobody. Correct: +1 Credibility, and the mole can no longer send code words. Wrong: −2. |
| 0:05 | **Round 3: Berlin Wall** (17 min) | | | | |
| 0:05 | News flash | 1 | **Next phase**. The hearing result is applied now. | Note in the log whether each team caught its mole. | Read the bulletin. |
| 0:06 | Investigate | 6 | — | — | — |
| 0:12 | Report | 1 | Watch "Reports in". | — | "Report screen, then Submit." |
| 0:13 | Decide | 4 | — | Watch for "Cable:" and Expose. Check the USSR "Jam". | Walk between teams. |
| 0:17 | India responds | 3 | — | — | — |
| 0:20 | Results | 2 | Scores, **What really happened ▶**, then **Next phase** after 2 minutes. | — | Read the card aloud. |
| 0:22 | **Round 4: Cuban Missile Crisis and Sino-Indian War** (17 min) | | | | |
| 0:22 | News flash | 1 | **Next phase**. | — | Read the bulletin. |
| 0:23 | Investigate | 6 | — | — | — |
| 0:29 | Report | 1 | — | — | — |
| 0:30 | Decide | 4 | — | — | Walk between teams. |
| 0:34 | India responds | 3 | **Blank the projector.** Sauat opens **Mole scoring** now. | Tick the goals each mole completed (check the hints against your tally). Close the window. | — |
| 0:37 | Results | 2 | Projector back on. Scores, **What really happened ▶**. | — | Read the card aloud. |
| 0:39 | **Debrief** | 10 | **Next phase**, then **Debrief reveal**. Nuraiym steps through it. | — | Lead the debrief (below). |
| 0:49 | Game over | 1 | Back to Host, **Next phase**: "Game over". | — | Thank everyone. |

### Debrief (Nuraiym, 10 minutes)

Step through the six steps at the top of the Debrief screen:

1. **Scores after Round 4**: the meter, Credibility, Budget and Development.
2. **The moles**: who they were and which sabotage goals they completed. Ask each mole to say how they did it, in one sentence.
3. **Mole points and winner**: mole points move the meter, then the winner is announced. India wins too if the meter is between 4 and 6 and Development is 6 or more.
4. **Every secret**: the Classified file from each round, and who used it.
5. **The Turkey deal**: it was in both Round 4 Classified files with no code word, so nobody could expose it, as in history.
6. **Discussion**: the three questions, one at a time:
   - "Which side's media worked best on India, and why?"
   - "Where did a secret change what the public believed?"
   - "Did media make the crisis more or less dangerous?"

Spend most of the time on step 6.

## If something goes wrong

| Problem | Who | Fix |
|---|---|---|
| A phone won't join, or a student changed device | Sauat | **Setup and codes**, then **Release** the code, then they type the code again. Blank the projector first. |
| A terminal laptop dies | Sauat | A teammate's laptop joins as **Team command terminal** with the PIN. If there is no laptop: **Manual mode**. |
| The Host laptop dies | Zhangir | Any computer: open the site, choose Host, enter the room code and Host key, **Resume game**. It takes control within about 20 seconds. |
| Running late | Zhangir | Press **Next phase** early in Investigate or Results. Do not cut the Report phase: the moles need it. |
| Running early | Zhangir | **+1 minute** in Decide. Talk is the point of the game. |
| A student shows their secret orders to others | Nuraiym | Carry on. The hearing and the debrief still work; teammates simply know more. |

Full troubleshooting is in `SETUP_AND_RESET.md`.
