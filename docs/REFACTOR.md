# Refaktoreringsplan för Git Pro

Målet är att göra det lättare att följa ett kommando från knapp till terminal
och en ändring i Git från arbetskatalog till graf. Börja med fel som kan påverka
användarens grenar. Dela sedan upp koden längs dessa två flöden och mät
prestandan före och efter varje optimering.

## Utgångsläge

[Projektplanen](PLAN.md) markerar fas 1–7 som klara men beskriver främst fas 1
i detalj. [README](../README.md) beskriver hur appen används. Den här planen
utgår från koden vid `300b6c2`, inklusive stöd för delade terminaler.

- [x] Kör `npm test` och `npm run lint`. Alla 25 tester i 8 filer gick igenom.
  Båda TypeScript-kontrollerna gick igenom. Lint-skriptet kontrollerar typer.
- [ ] Dokumentera nuläget i Windows enligt mätplanen nedan. Starttid och
  bildtider har ännu inte mätts.

Behåll Electron, strikt TypeScript, Git CLI, xterm.js, node-pty, SVG och Vitest.
Behåll isoleringen via preload och kanalnamnen i `src/shared/ipc.ts`. Grafen
ska vara skrivskyddad. Behåll befintliga delade terminaler och hashkopiering.
Hantera en eventuell ny detaljvy för commits separat.

## 1. Rätta kommandon och grenetiketter först

Gör en liten ändring per fel. Skriv först ett test som visar felet, rätta
beteendet och uppdatera berörd dokumentation i samma ändring.

- [ ] **Skapa gren.** I `CommandBar.ts` föreslår ”Create new branch”
  `git branch -m feature/`. När användaren fyller i namnet och kör kommandot
  byter Git namn på den aktuella grenen. Flytta förslaget till `commands.ts`
  och använd `git branch feature/`. Låt verktygstipset visa samma text.
  Verifiera i ett tillfälligt testrepo att det färdiga förslaget skapar en ny
  gren och lämnar ursprungsgrenen aktiv.
- [ ] **Bevara terminalraden.** README beskriver direktkörning av Status och
  automatisk `git fetch` inför fjärrebase. I dag kan `runCommand` och
  `runCommandAndWait` rensa raden och skicka Enter. Följ regeln i
  `AGENTS.md` för kommandoförslag. Lägg till text på befintlig rad och
  fokusera terminalen. Låt användaren köra fetch själv och därefter öppna
  grenlistan igen. Behåll separat bekräftelse för befintlig lokal
  grenradering. Testa med en simulerad PTY att förslag aldrig skickar
  radbrytning eller styrtecken som rensar raden.
- [ ] **Force push.** `resolveCommand` sätter in aktuellt grennamn direkt.
  Använd samma citering som för checkout för hela argumentet `+<branch>`.
  Testa vanliga namn och namn med apostrof. Kontrollera varning, exakt
  kommandotext och inaktiverad knapp vid frikopplad HEAD eller tomt repo.
- [ ] **Lokala grenar med snedstreck.** `parseRefDecorations` tolkar
  `feature/x` som en fjärrgren när den inte är HEAD. Ett befintligt test
  befäster detta. Använd `git log --decorate=full` i `gitRunner.ts` och
  identifiera typen genom `refs/heads/`, `refs/remotes/` och `refs/tags/`
  i `gitLogParser.ts`. Visa korta namn. Testa lokal gren, fjärrgren, tagg,
  HEAD-pil och frikopplad HEAD i samma testsvit.

## 2. Samla ansvaret för valt repo och uppdateringar

I dag kan mappval, OSC 7 från terminalen, Enter, fönsterfokus och
filbevakning starta överlappande uppdateringar. `refreshRepository` läser
`currentRepo.branch` efter ett `await` trots att terminalen då kan ha lämnat
repot. Även `REPO_GET_STATE` i huvudprocessen skriver tillbaka en sökväg
efter ett asynkront anrop. Följande scenarier behöver reproduceras i test.

- [ ] Flytta val, byte och avregistrering av bevakare till
  `src/main/repositorySession.ts`. Låt en statusläsning vara skrivskyddad.
  Samordna mappval, senaste repo och terminalbyte så att ett sent svar för
  A aldrig kan ersätta ett senare val av B.
- [ ] Samla `activateRepository`, `refreshRepository` och
  `syncRepoToTerminalCwd` i `src/renderer/repositoryController.ts`.
  Flytta tidsstyrning för Enter och fokus från kommandoraden hit.
  Skilj på byte av repo, uppdatering av samma repo och inget repo.
  En sökväg från terminalen ska aldrig starta om terminalen.
- [ ] Testa med styrda svar i omvänd ordning och simulerad tid i Vitest.
  Byt A → B, lämna A under en läsning och växla aktiv terminal.
  Graf, kommandon och bevakare ska följa senaste valet. Ett sent fel från
  A får inte visas i B. Ett nytt Git-meddelande under pågående läsning ska
  följas av en uppdatering.

## 3. Dela upp stora filer efter ansvar

Gör en rad i taget. Behåll komponenternas publika gränssnitt under flytten.
Separera rena kodflyttar från ändringar av beteende.

| Fil i dag | Föreslagen uppdelning | Kontroll efter flytt |
| --- | --- | --- |
| `main/index.ts` (594 rader) | Låt start och fönster vara kvar. Flytta menyn till `applicationMenu.ts`, lagring till `recentRepositoryStore.ts` och IPC till `ipc/{terminal,repo,git}.ts`. | Start, återställning, meny och avslut fungerar. Varje IPC-hanterare registreras en gång. |
| `renderer/commands/CommandBar.ts` (994) | Börja med `AboutDialog.ts`. Flytta sedan `RepositoryMenu.ts`, `BranchMenu.ts` och `RebaseDialog.ts`. Behåll kommandotext och validering i `commands.ts`. | Menyer stängs korrekt. Avbryt, fokus, grenbyte och ogiltigt antal commits fungerar. |
| `renderer/graph/GraphPane.ts` (568) | Flytta sidladdning till `commitHistory.ts`, synliga rader till `visibleRange.ts`, SVG till `renderGraphSvg.ts` och radinnehåll till `CommitRow.ts`. Behåll `GraphLayout.ts` ren. | Testa sidgränsen 500/501, en merge över gränsen, tom historik, fel och sena svar. |
| `renderer/terminal/TerminalPane.ts` (573) och `TerminalWorkspace.ts` (378) | Skilj xterm-inmatning och urklipp från sessionsstart, storleksändring och felvy. Isolera trädet för delade paneler från DOM och behåll navigering i `navigation.ts`. | Dela, byt fokus med Alt + pil, stäng och öppna igen. Bara aktiv session tar emot inmatning. |
| `renderer/styles.css` (1 083) | Behåll globala regler och temavariabler centralt. Flytta övriga regler till layout, graf, kommandon och terminal i befintlig ordning. | Jämför båda teman i smalt och brett fönster, även med dold graf. |

Använd namn som skiljer på att läsa, välja och uppdatera ett repo. Låt varje
komponent städa sina egna lyssnare, timers och observatörer i `destroy()`.
Samla anropen vid stängning i `renderer/main.ts`. Kommentera varför sena svar
ignoreras och hur sidgränser hanteras. Undvik att införa generella hjälpfiler
för kod som bara används i en komponent.

## 4. Mät och förbättra prestandan

Använd samma Windows-dator, byggläge, fönsterstorlek och testhistorik före
och efter ändringen. Kör varje scenario fem gånger. Anteckna medianen och
spara avvikande resultat. Använd DevTools Performance för rullning och
tillfälliga räknare i `runGit` och `loadPage` för att skilja Git-arbete från rendering.

| Scenario | Mätvärde | Före | Efter | Mål |
| --- | --- | --- | --- | --- |
| Start med 1 respektive 10 sparade repo | Tid till första graf och antal Git-anrop | – | – | Visa valt repo utan att invänta övriga. Undvik dubbel genomgång av listan. |
| Enter, fokus och bevakarsignal för samma ändring | Antal `git log` och position i listan | – | – | En läsning för samtidiga signaler. Behåll positionen när historiken är oförändrad. |
| Rulla i 10 sekunder med 500 respektive 10 000 inlästa commits | Bildtid vid 95:e percentilen och antal undersökta kanter per bildruta | – | – | Lägre bildtid för stor historik utan bortfall av långa förbindelser eller försämring vid 500. |

- [ ] **Start.** Huvudprocessen går igenom senaste repo innan den öppnar
  fönstret. Renderern begär sedan listan igen. Återanvänd pågående läsning,
  visa första giltiga repo tidigt och läs resten i bakgrunden. Testa även
  en borttagen mapp och saknad Git-installation som skilda fel.
- [ ] **Uppdatering.** Slå ihop samtidiga signaler i den gemensamma
  styrenheten. Kontrollera även ändrade taggar och grenar när HEAD har
  samma hash. Undvik att skriva om listan över senaste repo när den är identisk.
- [ ] **Rullning.** Grafen använder redan virtuella rader. `renderGraph`
  bygger ändå om alla synliga rader och går igenom alla kanter.
  Återanvänd `Intl.DateTimeFormat` och hoppa över omritning när synligt
  intervall, storlek och data är oförändrade. Om kantgenomgången fortfarande
  dominerar, indexera kanter per radintervall. Jämför mot hela kantlistan
  i test, även när båda ändpunkterna ligger utanför vyn.
- [ ] Fyll i tabellen och behåll de optimeringar som ger en upprepbar
  förbättring. Kontrollera att minnesanvändningen stabiliseras efter
  upprepade repobyten och stängda terminaler.

## När en ändring är klar

- [ ] Kör `npm test` och `npm run lint`. Kör även `npm run build` efter
  modulflyttar och före leverans.
- [ ] Kontrollera berörda flöden med `npm run dev` i Windows. Använd ett
  tillfälligt repo för Git-ändringar. Testa förslag utan att genomföra en
  force push.
- [ ] Dokumentera nya fel med reproduktionssteg, förväntat resultat och
  regressionstest. Uppdatera README vid synliga beteendeändringar och
  bocka av arbetet här först när kontrollen är gjord.
