# Erpegownik: stan i plany

🇬🇧 [English version](../en/roadmap.md)

Kolejność prac od początku była taka: najpierw to, co działa przy jednym użytkowniku i od razu daje pożytek (dziennik i statystyki), potem drużyna, zapisy i społeczność, na końcu karty postaci. Wszystkie pięć etapów jest gotowych; dalej rozwijane są głównie karty kolejnych systemów.

## Co jest gotowe

| Etap | Zakres |
|---|---|
| 1. Dziennik | konta (e-mail, Google), sesje i kampanie, własna lista systemów, kalendarz, statystyki, panel administratora, PL/EN, jasny i ciemny motyw |
| 2. Drużyna | zaproszenia do kampanii linkiem, ankiety terminów z gośćmi, zapowiedzi MG, powiadomienia w aplikacji |
| 3. Zapisy | sesje otwarte z miejscami i listą oczekujących, eksport `.ics` i link do Kalendarza Google, logowanie przez Discorda |
| 4. Społeczność | znajomi i profile do wyszukania, zaproszenia do znajomych, link do znajomych, publiczna lista otwartych sesji, eksport danych konta, przekazanie kampanii i rola MG, agenci AI przez MCP |
| 5. Karty postaci | karty i rzuty kośćmi dla dziesięciu systemów, kreatory postaci, bot do rzutów na Discordzie, dziennik rzutów kampanii, wspólne karty drużyny, linki do podglądu karty, kości z ekipą |

Szczegółowa lista zmian jest w [wydaniach na GitHubie](https://github.com/RadzuPL/erpegownik/releases).

## Czego jeszcze nie ma w kartach

Pełne tabele (co zbudowano, czego nie, z numerami stron) są w [rules.md](rules.md). W skrócie:

- **Mag, Mroczny Graal**: Mag nie ma jeszcze akcji rozszerzonych i przeciwstawnych; Mroczny Graal nie ma rozwoju ani Opierania się Wiatrom (zasady opcjonalne polskiego wydania).
- **Tajemnice Pętli i Powodzi**: brak rzutu na śmierć z Powodzi, doświadczenia i zakończenia Tajemnicy; pokoje kości z ekipą nie rzucają pulą Year Zero.
- **Vaesen**: brak tabeli Zasobności z kupowaniem ekwipunku, rzutów Siedziby i wspólnej karty dla jednostrzału.
- **Delta Green**: brak rzutu Śmiertelności i zasad utraty Poczytalności.
- **Kepler**: brak rzutu obrażeń, działania cech w rzucie i wydawania doświadczenia.
- **Fallout 2D20**: brak wydawania doświadczenia krok po kroku, ran, głodu i zmęczenia w rzutach, pancerza wspomaganego i startu powyżej 1. poziomu.
- **Iron Angels**: brak obrażeń z ataku, Ran Krytycznych, Traum, Punktów Determinacji i doświadczenia.

## Następne kroki

1. **Agenci AI, etap 2**: logowanie OAuth 2.1 (PKCE, dynamiczna rejestracja klienta, ekran zgody), żeby działały klienty, które nie przyjmują tokena; rzuty kośćmi z karty przez agenta. Zobacz [mcp.md](mcp.md).
2. **Świat Mroku**: kolejne gry linii jako osobne karty w tym samym systemie (np. *Wampir: Maskarada*, *Wilkołak: Apokalipsa*), każda po sprawdzeniu zasad w podręczniku.
3. **Kości**: rzuty przeciwstawne między dwiema kartami, osobista historia rzutów trzymana na serwerze.
4. **Więcej zasad opcjonalnych i domowych** na kartach.

## Pomysły na kiedyś

- Statystyki wspólne dla drużyny (za zgodą uczestników).
- Powiadomienia e-mailem albo na Discordzie (model danych ma na to miejsce).
- Eksport karty do Roll20 lub Foundry.
- Kolejne systemy, np. D&D 3.5 (najpierw trzeba sprawdzić silnik na jego kumulujących się premiach).

## Znane ograniczenia

- Historia rzutów karty jest trzymana tylko w przeglądarce (ostatnie 60 wpisów na kartę); to, co trafia do dziennika kampanii, jest na serwerze.
- Limity zapytań są trzymane w pamięci i zerują się po restarcie.
- Pokoje kości z ekipą istnieją tylko w pamięci serwera i znikają po restarcie.
