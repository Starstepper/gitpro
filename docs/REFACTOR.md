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
- [x] Starttid och bildtider i Windows mättes mot `94b26ea` i steg 4.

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

Mätningarna jämför `94b26ea` med steg 4 på samma Windows-dator.
Resultaten är medianer av fem körningar i produktionsbygge med ett
1 280 × 800-fönster. Testrepot hade 10 000 linjära commits, de nio
övriga en commit var. Git kördes på riktigt. Terminalstarten simulerades
under tidmätningen för att isolera grafens arbete. Tillfälliga räknare
i `runGit` och `loadPage` togs bort efteråt.

| Scenario | Före | Efter |
| --- | --- | --- |
| Första graf, 1 repo | 729 ms, 7 Git-anrop | 648 ms, 5 Git-anrop |
| Första graf, 10 repo | 2 138 ms, 43 Git-anrop | 711 ms, 13 Git-anrop vid första grafen, 23 totalt |
| Enter, fokus och bevakarsignal vid 3 200 px | 3 `git log`, 3 sidläsningar, 0 px efteråt | 1 `git log`, 1 sidläsning, 3 200 px efteråt |
| Rullning, 500 commits | 17,8 ms p95, 498 kanter per bildruta | 9,9 ms p95, 82 kanter per bildruta |
| Rullning, 10 000 commits | 18,2 ms p95, 9 974 kanter per bildruta | 10,2 ms p95, 82 kanter per bildruta |

- [x] **Start.** Fönstret öppnas parallellt med Git. Valet återställs så
  fort första giltiga sökvägen hittats. Menyn delar samma läsning.
  Tester skiljer en borttagen mapp från en saknad Git-installation.
  En oförändrad lista skrivs inte om och en första OSC 7 för redan vald
  katalog utlöser ingen extra läsning.
- [x] **Uppdatering.** Enter och fokus rapporterades samtidigt, följt
  av en bevakarsignal efter 40 ms. Alla fem försök gav samma resultat.
  Git-signaler under en pågående statusläsning följs fortfarande upp.
  Vid uppdatering kontrolleras även taggar och grenar på tidigare sidor.
  Sidor hämtas i grupper om 500 vid rullning. Uppdatering av redan
  inlästa rader använder högst 10 000 commits per Git-anrop.
- [x] **Rullning.** Återanvänd datumformateraren och hoppa över omritning
  när intervall, storlek och data är oförändrade. Kanterna ligger i
  startradsordning, så genomgången slutar vid första källrad efter vyn.
  Tester jämför med hela kantlistan, även för kanter som korsar hela vyn.
  Inget extra index infördes. Före det tidiga avbrottet var p95 för
  själva omritningen 2,1 ms vid både 500 och 10 000 rader. Kantantalet
  beror på rullpositionen och kan bli högre längre ned i listan.

### Mätunderlag

Starttiden mäts från start av Electron-processen till första bildrutan
efter att grafens rader lagts in. Git-anrop räknas vid start av anropet.
En första variant som väntade på det första repot innan fönstret öppnades
gav 755 ms med ett repo. Den ersattes av parallell start.

Rullningen gick från toppen med 1 000 px/s i 10 sekunder. Inga sidor
lästes under rullningen. DevTools Performance-spårning användes via
Chromium-protokollet (`devtools.timeline`). Bildtid avser p95 av
intervallen mellan `requestAnimationFrame`-anrop. Antalet undersökta
kanter är snittet per bildruta, inklusive rutor utan omritning.

| Mått i ms | Före, fem körningar | Efter, fem körningar |
| --- | --- | --- |
| Start, 1 repo | 773 · 721 · 751 · 718 · 729 | 649 · 656 · 645 · 621 · 648 |
| Start, 10 repo | 2 138 · 2 136 · 2 198 · 2 128 · 2 157 | 749 · 668 · 711 · 711 · 704 |
| Bildtid p95, 500 | 13,8 · 17,8 · 18,5 · 17,6 · 17,9 | 7,3 · 7,2 · 10,3 · 9,9 · 10,4 |
| Bildtid p95, 10 000 | 16,4 · 15,7 · 18,3 · 18,2 · 18,2 | 10,6 · 10,4 · 10,0 · 10,2 · 9,9 |

En körning fick ingen första bildruta inom tidsgränsen och en rullserie
stannade utan bilddata. Båda rullserierna kördes därför om med
bakgrundsbegränsning avstängd i mätkopiorna. Den första baslinjen gav
13,3 respektive 13,0 ms. Förbättringen syns mot båda baslinjerna,
men storleken varierar med förhållandena på datorn.

### Minneskontroll och verifiering av steg 4

- [x] **Minne.** I utvecklingsversionen med Git Bash växlade testet
  mellan två tillfälliga repon, delade terminalen och stängde den extra
  terminalen i varje cykel. DevTools mätte rendererns JavaScript-heap
  efter skräpinsamling var fjärde cykel. Efter 12–32 cykler låg den
  mellan 5,45 och 5,56 MiB. Två mätningar i vila gav 5,52 MiB.
  Antalet DOM-noder (298) och lyssnare (81) var konstant. Rendererns
  arbetsminne var 104–109 MiB efter 12–32 cykler och 103 MiB i vila.
  Det tyder på stabilisering under testperioden.
- [x] **Windows.** I första försöket steg nodantalet till 444 och
  kontrollen av synlig terminaltext nådde tidsgränsen. Vid omkörning med
  bakgrundsbegränsning avstängd i testkopian verifierades både skickad
  text och visning av `git status` utan Enter efter 32 cykler.
  Det kända `AttachConsole failed` från steg 2 förekom vid stängning.
  Electron avslutades med kod 0. Inga push-kommandon kördes.
- [x] **Kontroller.** 72 tester i 16 filer, `npm run lint` och
  `npm run build` gick igenom. README beskriver start och rullposition.

## Regressionskontroll för nästlade terminaldelningar

Välj **Split Horizontally**, aktivera den övre terminalen och välj
**Split Vertically**. Tidigare fick den inre avdelaren den yttre
delningens stil och syntes bara som ett vågrätt grepp högst upp.
Reglerna i `layout.css` gäller nu bara delningens direkta barn.

Kontrollera att den inre avdelaren täcker hela höjden och har ett
centrerat lodrätt grepp. Dra den i sidled, dela en av de övre panelerna
horisontellt igen och ändra fönsterstorleken. Varje avdelare ska behålla
sin riktning och täcka sin egen panel. Verifierat i Electron med
simulerade terminaler.

## Gemensam graf för lokala grenar och fjärrgrenar

- [x] Visa historiken för HEAD, alla lokala grenar och alla lokalt kända
  fjärrgrenar. Markera HEAD och följ första föräldern i blått genom mergar.
- [x] Visa hur många commits varje lokal gren ligger före och efter sin
  konfigurerade fjärrgren. Grenlistan navigerar utan att byta gren.
  Första sidan vid inläsning och uppdatering använder ett extra
  `git for-each-ref` jämfört med mätningarna i steg 4.

Regressionstest i `GraphLayout.test.ts` täcker en nyare fjärrgren och en
lokal merge med gemensam förälder längre ned. Om ett spår återanvänds
för tidigt ser grenarna ut att gå ihop på fel rad. Spåren ska förbli
separata fram till den gemensamma föräldern.

Verifierat med 78 tester, typkontroll, bygge och `npm run dev` i en
separat projektkopia med simulerad terminal. I testrepot med 531 commits
kontrollerades båda teman, navigering till sista raden utan byte av
gren och automatisk uppdatering från två commits före och två efter
till synkroniserad när `origin/main` flyttades till samma commit som `main`.

## När en ändring är klar

- [ ] Kör `npm test` och `npm run lint`. Kör även `npm run build` efter
  modulflyttar och före leverans.
- [ ] Kontrollera berörda flöden med `npm run dev` i Windows. Använd ett
  tillfälligt repo för Git-ändringar. Testa förslag utan att genomföra en
  force push.
- [ ] Dokumentera nya fel med reproduktionssteg, förväntat resultat och
  regressionstest. Uppdatera README vid synliga beteendeändringar och
  bocka av arbetet här först när kontrollen är gjord.
