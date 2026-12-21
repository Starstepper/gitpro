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

- [x] **Skapa gren.** ”Create new branch” och verktygstipset använder nu
  `git branch feature/` från `commands.ts`. Bekräftat i ett tillfälligt repo
  att `feature/ui` skapas och `main` förblir aktiv.
- [x] **Bevara terminalraden.** Status och den nya Fetch-knappen infogar text
  och fokuserar terminalen. Kommandoförslag med styrtecken avvisas.
  Rebase-menyn läser lokalt kända fjärrgrenar. Användaren kör själv
  `git fetch` vid behov och öppnar sedan menyn igen. Lokal grenradering
  har kvar sin separata bekräftelse.
- [x] **Force push.** Hela argumentet `+<branch>` citeras vid behov.
  Tester täcker vanliga namn, apostrof, dollartecken, varning, frikopplad
  HEAD och tomt repo.
- [x] **Lokala grenar med snedstreck.** `git log --decorate=full` ger
  parsern fullständiga referenser. Grafen visar korta namn och skiljer
  lokala grenar från fjärrgrenar och taggar.

Verifierat med 40 godkända tester, typkontroll och produktionsbygge.
Ett separat Electron-test använde ett tillfälligt Git-repo och simulerad
terminal för att kontrollera kommandotext, fokus och grenetiketter.
Inga fetch- eller push-kommandon kördes.

## 2. Samla ansvaret för valt repo och uppdateringar

- [x] `src/main/repositorySession.ts` samordnar återställning, mappval,
  senaste repo och terminalbyte. Statusläsning är skrivskyddad. Bevakare
  som startar för sent stängs och deras händelser ignoreras.
- [x] `src/renderer/repositoryController.ts` hanterar val, OSC 7, Enter,
  fönsterfokus och Git-meddelanden. Terminalbyte startar inte om skalet.
  Kommandoförslag är avstängda medan terminalens sökväg kontrolleras.
- [x] Regressionstester i `repositorySession.test.ts` och
  `repositoryController.test.ts` styr svarsordning och tid. Starta en
  läsning för A och byt till B eller lämna repot innan A svarar. Tidigare
  kunde A återställas eller en tom reporeferens läsas. Nu följer graf,
  kommandon och bevakare senaste valet även om A svarar med fel.
  En Git-signal under en statusläsning utlöser en ny läsning.

Verifierat med 53 godkända tester, typkontroll och produktionsbygge.
Ett automatiserat Windows-test med `npm run dev`, Git Bash och två
tillfälliga repon kontrollerade återställning, delade terminaler, byte
av aktiv terminal, grenbyte via filbevakaren, katalog utanför Git,
simulerat mappval, senaste repo och infogning av `git status`.

**Känt problem vid avslut.** Dela terminalen,
öppna ett annat repo via mappval och avsluta appen. PTY-processerna
ska stängas utan fel. Hjälpprocessen i `node-pty` loggade ibland
`AttachConsole failed` även på `15bb455`. Windows-testet klarade alla
funktionskontroller och Electron avslutades med kod 0.

## 3. Dela upp stora filer efter ansvar

- [x] **Huvudprocessen.** Start och fönster ligger kvar i `main/index.ts`.
  Menyn finns i `applicationMenu.ts`, lagring i `recentRepositoryStore.ts`
  och IPC i `ipc/{terminal,repo,git}.ts`. Återställning och menyer fungerade.
  Alla 16 IPC-hanterare registrerades en gång var.
- [x] **Kommandoraden.** `AboutDialog.ts`, `RepositoryMenu.ts`, `BranchMenu.ts`
  och `RebaseDialog.ts` ansvarar för menyer och dialoger. Kommandotext och
  validering ligger kvar i `commands.ts`. Kontrollerat menybyte, avbryt,
  fokus, ogiltigt antal commits och infogning av grenbyte utan Enter.
- [x] **Grafen.** Sidladdning, synliga rader, SVG och radinnehåll finns i
  `commitHistory.ts`, `visibleRange.ts`, `renderGraphSvg.ts` och `CommitRow.ts`.
  Tester täcker sidgränsen 500/501 med merge, tom historik, fel, sena svar
  och synliga rader. Hashkopiering kontrollerades med simulerat urklipp.
- [x] **Terminalen.** Separata moduler för inmatning och urklipp, session,
  storlek, felvy och tema. `terminalTree.ts` hanterar delningar utan DOM.
  Navigering ligger kvar i `navigation.ts`. Kontrollerat båda delningsriktningarna,
  Alt + pil, inmatning i aktiv session, stängning och återöppning.
- [x] **Stilmallar.** Globala regler och temavariabler finns i `styles.css`.
  De sju filerna i importordning motsvarar exakt den tidigare stilmallen.
  Båda teman kontrollerades vid 740 och 1 280 pixlars fönsterbredd med
  synlig och dold graf.

Verifierat med 61 godkända tester i 13 filer, typkontroll, produktionsbygge
och ett automatiserat Windows-test via `npm run dev` i en projektkopia
med separat appprofil, Git Bash och två tillfälliga repon.

**Uppföljning av PTY-felet från steg 2.** I `node-pty` startar
`WindowsPtyAgent.kill()` en hjälpprocess som hämtar konsolens processlista
samtidigt som konsolen stängs. `AttachConsole failed` återkom vid avslut.
Ett separat försök med experimentella `useConptyDll` i testkopian
misslyckades vid start eftersom `conpty.dll` inte hittades på förväntad
plats. Projektet använder fortsatt Windows vanliga ConPTY. En eventuell
ändring av PTY-hanteringen behöver testas separat i installerad app.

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
