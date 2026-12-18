import type { Locale } from '@chronomancer/engine';

/**
 * The privacy policy and the terms of service, in both languages.
 *
 * Every statement here is meant to be true of the code (what is stored, for how long, who sees it): when a feature changes what
 * is kept or shown, change the matching sentence in the same commit. The facts and their sources are listed in
 * `docs/en/legal.md`. The controller is whoever set OPERATOR_NAME and CONTACT_EMAIL for the instance.
 */

/** A paragraph, or a list (an item written as `Lead — rest` shows its lead in bold). */
export type Block = string | string[];
export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}
export interface LegalDoc {
  title: string;
  intro: string;
  sections: Section[];
}
export interface Operator {
  name: string;
  email: string;
  /** The proxy in front of the instance: `cloudflare`, `none`, or a name (PRIVACY_PROXY). */
  proxy?: string;
  /** The mail service: `google`, `none`, or a name (PRIVACY_MAIL). */
  mail?: string;
}
export type LegalKind = 'privacy' | 'terms';

/** The day the texts below took effect (shown on the pages). */
export const LEGAL_DATE = '2026-11-19';
export const legalDate = (lang: Locale): string =>
  new Date(`${LEGAL_DATE}T12:00:00Z`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function legalDoc(kind: LegalKind, lang: Locale, op: Operator): LegalDoc {
  const who = op.name || (lang === 'pl' ? 'administrator tej instancji' : 'the administrator of this instance');
  const mail = op.email || (lang === 'pl' ? '(adres nie został jeszcze podany)' : '(address not given yet)');
  if (kind === 'privacy') return lang === 'pl' ? privacyPl(who, mail, processorsPl(op)) : privacyEn(who, mail, processorsEn(op));
  return lang === 'pl' ? termsPl(who, mail) : termsEn(who, mail);
}

/** The proxy and the mail service named in section 4 (the defaults are the reference deployment's: Cloudflare and Google). */
function processorsPl(op: Operator): string[] {
  const out: string[] = [];
  const proxy = op.proxy || 'cloudflare';
  if (proxy === 'cloudflare') out.push('Cloudflare — serwis jest udostępniany w Internecie przez Cloudflare (tunel), który obsługuje ruch, w tym adresy IP odwiedzających; w Cloudflare jest też prowadzona domena serwisu.');
  else if (proxy !== 'none') out.push(`${proxy} — serwis jest udostępniany w Internecie przez ${proxy}, który obsługuje ruch, w tym adresy IP odwiedzających.`);
  const m = op.mail || 'google';
  if (m === 'google') out.push('Google (poczta) — wiadomości o koncie wysyłamy przez serwer SMTP Google, z adresu w domenie serwisu; Google widzi adres odbiorcy i treść wiadomości.');
  else if (m !== 'none') out.push(`${m} (poczta) — wiadomości o koncie wysyłamy przez serwer pocztowy ${m}, który widzi adres odbiorcy i treść wiadomości.`);
  return out;
}

function processorsEn(op: Operator): string[] {
  const out: string[] = [];
  const proxy = op.proxy || 'cloudflare';
  if (proxy === 'cloudflare') out.push('Cloudflare — the service is reachable on the Internet through Cloudflare (a tunnel), which handles the traffic, including the IP addresses of visitors; the domain of the service is also kept at Cloudflare.');
  else if (proxy !== 'none') out.push(`${proxy} — the service is reachable on the Internet through ${proxy}, which handles the traffic, including the IP addresses of visitors.`);
  const m = op.mail || 'google';
  if (m === 'google') out.push('Google (mail) — we send messages about the account through the SMTP server of Google, from an address in the domain of the service; Google sees the address of the recipient and the text of the message.');
  else if (m !== 'none') out.push(`${m} (mail) — we send messages about the account through the mail server of ${m}, which sees the address of the recipient and the text of the message.`);
  return out;
}

function privacyPl(who: string, mail: string, processors: string[]): LegalDoc {
  return {
    title: 'Polityka prywatności',
    intro: 'Tu opisujemy, jakie dane zbiera Erpegownik, po co, komu je pokazuje, jak długo je trzyma i jakie masz prawa. Piszemy tak, jak to naprawdę działa.',
    sections: [
      {
        id: 'kto',
        title: '1. Kto odpowiada za Twoje dane',
        blocks: [
          `Administratorem danych osobowych w rozumieniu RODO (rozporządzenia 2016/679) jest ${who} (dalej: Administrator). Kontakt w sprawach danych osobowych i serwisu: ${mail}.`,
          'Erpegownik to serwis dla grup grających w gry fabularne: dziennik sesji i kampanii z kalendarzem, ankiety terminów, zapisy na sesje, statystyki, karty postaci, rzuty kośćmi i pokoje z kośćmi. Kod aplikacji jest otwarty, ale ta polityka dotyczy tylko tej instalacji, prowadzonej przez Administratora.',
        ],
      },
      {
        id: 'dane',
        title: '2. Jakie dane przetwarzamy i po co',
        blocks: [
          'Przetwarzamy tylko to, co jest potrzebne do działania serwisu. Podanie adresu e-mail i hasła (albo zalogowanie przez Google lub Discord) jest dobrowolne, ale bez tego nie da się założyć konta. Pozostałe dane podajesz, jeśli chcesz z danej funkcji korzystać.',
          [
            'Konto — adres e-mail, skrót hasła (samego hasła nie znamy i nie przechowujemy), nazwa wyświetlana (nieobowiązkowa, potrzebna do znajomych i dołączania do kampanii), wybrany język, daty założenia i aktywacji, ustawienia konta (np. czy inni mogą Cię znaleźć po nazwie oraz jak wysokie są pola tekstowe kart, które sam rozciągnąłeś, żeby wyglądały tak samo na każdym urządzeniu). Cel: założenie i prowadzenie konta oraz logowanie. Podstawa: umowa o korzystanie z serwisu (art. 6 ust. 1 lit. b RODO).',
            'Logowanie przez Google lub Discord — identyfikator Twojego konta u dostawcy i zweryfikowany adres e-mail. Imię z Google nie jest zapisywane. Zdjęcie z Google lub Discorda pobieramy i zapisujemy jako obrazek konta tylko wtedy, gdy konto zakłada się tym logowaniem albo gdy sam o to prosisz przyciskiem na stronie Konto (zob. „Twoje treści”). Przy samym powiązaniu Discorda z kontem (dla rzutów na Discord) zapisujemy tylko identyfikator Discorda. Tokeny dostępu do tych serwisów od razu odrzucamy. Podstawa: art. 6 ust. 1 lit. b RODO.',
            'Logowanie (sesje) — skrót losowego klucza sesji, daty rozpoczęcia i wygaśnięcia oraz nazwa przeglądarki (User-Agent). Cel: utrzymanie zalogowania i bezpieczeństwo konta. Podstawa: art. 6 ust. 1 lit. b i f RODO (uzasadniony interes: ochrona konta i serwisu).',
            'Twoje treści — sesje, kampanie, systemy gier, uczestnicy (konta albo imiona wpisane ręcznie), daty, notatki, ankiety terminów i głosy, zapisy na sesje, oznaczenia nieobecności na sesji, rzuty kośćmi, które sam wyślesz do dziennika kampanii (nazwa postaci, Twoja nazwa, wynik i czas; widzą je uczestnicy tej kampanii, przechowujemy do 300 ostatnich rzutów sesji i nie dłużej niż 180 dni), obrazek konta (wgrany i przycięty przez Ciebie albo pobrany od dostawcy logowania; widzą go osoby, które widzą też Twoją nazwę: z Twojej kampanii lub sesji, Twoi znajomi, administrator), karty postaci (wartości, ustawienia, notatki, obrazek postaci, Twoje tagi kart, które widzisz tylko Ty; jeśli sam utworzysz link do podglądu karty, każdy, kto ma link, widzi kartę tylko do odczytu, bez notatek i ustawień, razem z obrazkiem postaci: link „zawsze aktualny” pokazuje ją na bieżąco, link „migawka” z chwili utworzenia lub ostatniego odświeżenia, a do czasu wyłączenia linku zapisujemy też kopię wpisanych wartości z migawki; jeśli mistrz gry ustawi swoją kartę jako wspólną kartę kampanii, na przykład siedzibę, wszyscy uczestnicy tej kampanii widzą ją w całości i mogą zmieniać jej wartości, ale nie notatki, ustawienia ani obrazek, a karta pozostaje kartą jej właściciela), znajomi, zaproszenia, powiadomienia. Cel: świadczenie usługi, którą wybierasz. Podstawa: art. 6 ust. 1 lit. b RODO. Zapisujemy dokładnie to, co wpiszesz: daty i godziny bez stref czasowych, bez domysłów i bez uzupełniania danymi z innych źródeł.',
            'Goście w ankiecie terminów (bez konta) — podane imię, głosy i skrót klucza, dzięki któremu możesz później poprawić swój głos. Cel: umożliwienie głosowania. Podstawa: art. 6 ust. 1 lit. b RODO. Głosy gości są usuwane 30 dni po zamknięciu ankiety.',
            'Wiadomości e-mail — wysyłamy tylko te związane z kontem: link aktywacyjny i link do ustawienia nowego hasła. Nie wysyłamy newsletterów ani reklam. Wiadomości nie zawierają obrazków ładowanych z zewnątrz, więc nic nie zdradza, że ktoś je otworzył. Podstawa: art. 6 ust. 1 lit. b RODO.',
            'Pokoje z kośćmi drużynowymi — nazwa pokoju, rzuty (ostatnie 100), nazwa postaci wpisana w rzucie i, jeśli jesteś zalogowany, nazwa wyświetlana konta. Widzą to osoby, które są w tym pokoju. Pokoje istnieją wyłącznie w pamięci serwera: nie trafiają do bazy danych, znikają po restarcie, a pusty pokój po 2 godzinach. Podstawa: art. 6 ust. 1 lit. b RODO.',
            'Agenci AI — jeśli utworzysz token na stronie „Agenci AI”, zapisujemy jego nazwę, skrót SHA-256 (samego tokenu nie znamy po jego wyświetleniu), pierwsze znaki do rozpoznania, uprawnienia, daty utworzenia, ważności i ostatniego użycia oraz krótki dziennik tego, co agent zapisał na koncie (ostatnie 200 wpisów, widoczne tylko dla Ciebie). Agent, któremu dasz token, działa na Twoim koncie i widzi Twoje dane tak, jak Ty; to Ty wybierasz program agenta i odpowiadasz za to, komu go powierzasz — treść, którą agent odczyta, trafia do jego dostawcy. Token odwołasz w każdej chwili, a import dokonany przez agenta możesz cofnąć. Podstawa: art. 6 ust. 1 lit. b RODO.',
            'Rzuty na Discord — jeśli połączysz Discorda z kontem i wskażesz kanał, serwer wysyła tam wynik rzutu (z nazwą postaci) pod Twoim imieniem i z Twoim obrazkiem. Zapisujemy wybrany serwer i kanał. Treść trafia na Twój kanał i jest widoczna dla jego członków; dalej odpowiada za nią Discord. Podstawa: art. 6 ust. 1 lit. b RODO.',
            'Zabezpieczenia i dzienniki serwera — adres IP jest używany tylko chwilowo, w pamięci serwera, do ograniczania liczby żądań (ochrona przed nadużyciami) i nie trafia do bazy danych. Dziennik pracy serwera zawiera m.in. komunikaty o błędach z nazwą żądanego adresu i przyczyny nieudanych logowań przez Google lub Discord. Gdy serwis nie ma skonfigurowanej poczty, adres odbiorcy i temat wiadomości trafiają do tego dziennika. Podstawa: art. 6 ust. 1 lit. f RODO (bezpieczeństwo i utrzymanie serwisu).',
          ],
          'Nie zbieramy danych wrażliwych i nie prosimy o nie. Jeśli sam wpiszesz je w swoich notatkach, zostają w Twoich treściach i obowiązują je te same zasady.',
        ],
      },
      {
        id: 'widza',
        title: '3. Kto widzi Twoje dane',
        blocks: [
          [
            'Inni użytkownicy — widzą Twoją nazwę wyświetlaną, a treści tylko wtedy, gdy je z nimi dzielisz: jako uczestnik sesji lub członek kampanii, osoba z linkiem do ankiety lub zapisów, znajomy. Cudzych adresów e-mail użytkownicy nigdy nie widzą. Link do ankiety, zapisów lub zaproszenia działa jak klucz: każdy, kto go ma, ma dostęp do tego, co ten link otwiera.',
            'Administrator serwisu — widzi adresy e-mail i listę kont oraz może przeglądać karty postaci (bez ich notatek). Nie ma wglądu w dziennik sesji ani kampanie innych osób.',
            'Prowadzący kampanię albo sesję — widzi karty postaci graczy przypiętych do swojej kampanii albo przyniesionych na jego sesję (bez notatek) i może pisać w niej ogłoszenia. Prowadzącym kampanii jest jej właściciel, jeśli ma tam rolę MG, albo członek, któremu właściciel nadał rolę MG. Prowadzącym sesji jest jej organizator, jeśli ma tam rolę MG, albo konto, które organizator wskaże jako MG sesji. Właściciel może przekazać kampanię innemu członkowi, ale tylko za jego zgodą: wtedy kampania, jej sesje (z notatkami) i ankiety należą do nowego właściciela, a dotychczasowy zostaje w niej jako gracz i dalej je widzi.',
            'Gracz z tej samej kampanii albo sesji — widzi podstawy cudzej karty postaci (sekcję z imieniem postaci, graczem, wiekiem i archetypem oraz obrazek), nigdy reszty karty ani notatek.',
            'Odwiedzający bez konta — widzi publiczną listę otwartych sesji (liczby miejsc i nazwę organizatora, nigdy nazw zapisanych osób) oraz Nowości.',
          ],
        ],
      },
      {
        id: 'odbiorcy',
        title: '4. Komu przekazujemy dane',
        blocks: [
          'Nie sprzedajemy danych, nie ma u nas reklam ani profilowania, a decyzje nie zapadają automatycznie. Do działania serwisu korzystamy z usług innych podmiotów, które mogą przetwarzać dane w naszym imieniu lub jako odrębni administratorzy:',
          [
            'Hosting — serwis działa na serwerze prowadzonym przez Administratora.',
            ...processors,
            'Google i Discord (logowanie) — tylko jeśli z nich korzystasz: do logowania, a w przypadku Discorda także do wysyłania rzutów. Zasady ich przetwarzania danych opisują ich własne polityki prywatności.',
          ],
          'Część tych podmiotów może przetwarzać dane poza Europejskim Obszarem Gospodarczym (np. w USA), na podstawie własnych zabezpieczeń przewidzianych w RODO, takich jak standardowe klauzule umowne lub decyzja o odpowiedniości (Data Privacy Framework).',
          'Kopie zapasowe — Administrator może wykonywać kopie bazy danych. Dane usunięte z serwisu mogą przez jakiś czas pozostać w takich kopiach, ale nie są z nich przywracane do działania serwisu bez potrzeby.',
        ],
      },
      {
        id: 'czas',
        title: '5. Jak długo trzymamy dane',
        blocks: [
          [
            'Konto i Twoje treści — do chwili usunięcia konta (strona Konto, „Usuwanie konta”). Wtedy usuwamy Twoje dane, a Twoje imię we wpisach, które widzą inni (np. na liście uczestników cudzej sesji), zastępujemy oznaczeniem „deleted user”.',
            'Sesje — do wygaśnięcia (domyślnie 30 dni od zalogowania) albo do wylogowania; wygasłe są czyszczone co godzinę.',
            'Konto, którego adres e-mail nie został potwierdzony — usuwane po 7 dniach od założenia (nie zdążyło niczego zapisać, bo nie da się na nie zalogować).',
            'Link aktywacyjny — ważny 24 godziny; link do nowego hasła — 1 godzinę; zaproszenie do znajomego — 14 dni. Zużyte i wygasłe tokeny są czyszczone.',
            'Głosy gości w ankiecie — 30 dni po zamknięciu ankiety.',
            'Rzuty w dzienniku kampanii — do 300 ostatnich rzutów sesji i nie dłużej niż 180 dni od rzutu; znikają też razem z sesją lub kampanią.',
            'Przeczytane powiadomienia — 90 dni od przeczytania.',
            'Pokoje z kośćmi — w pamięci serwera: pusty pokój znika po 2 godzinach, a osoba, która zamknęła stronę, jest zapominana po 5 minutach.',
          ],
        ],
      },
      {
        id: 'prawa',
        title: '6. Twoje prawa',
        blocks: [
          'Masz prawo do: dostępu do swoich danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu wobec przetwarzania opartego na uzasadnionym interesie (art. 15–21 RODO). Zgodę na zapamiętywanie ustawień w przeglądarce możesz cofnąć w każdej chwili („Ustawienia cookies” w stopce); cofnięcie nie wpływa na zgodność z prawem tego, co zrobiono wcześniej.',
          [
            'Pobranie danych — Konto, „Pobierz swoje dane”: jeden plik JSON z Twoimi danymi, bez hasła, bez linków działających jak klucz i bez cudzych adresów e-mail.',
            'Usunięcie konta — Konto, „Usuwanie konta”. Konto z hasłem potwierdzasz hasłem, konto z samym Google lub Discordem — swoim adresem e-mail.',
            'Sprostowanie — adres e-mail i nazwę wyświetlaną zmienisz na stronie Konto; w pozostałych sprawach napisz na adres kontaktowy.',
            'Widoczność — to, czy inni mogą Cię znaleźć po nazwie, ustawiasz sam (domyślnie nie mogą).',
          ],
          `W każdej sprawie dotyczącej danych napisz na ${mail}. Masz też prawo wnieść skargę do Prezesa Urzędu Ochrony Danych Osobowych (ul. Stawki 2, 00-193 Warszawa, https://uodo.gov.pl).`,
        ],
      },
      {
        id: 'cookies',
        title: '7. Ciasteczka i pamięć przeglądarki',
        blocks: [
          'Nie używamy reklam, analityki, pikseli śledzących ani skryptów i czcionek z cudzych serwerów. To, co zapisujemy w Twojej przeglądarce, dzieli się na dwie części.',
          'Niezbędne, bez zgody — bez nich serwis nie zrobiłby tego, o co go prosisz:',
          [
            'erp_session — ciasteczko, które utrzymuje zalogowanie (HttpOnly, SameSite=Lax, na HTTPS także Secure); ważne do 30 dni albo do wylogowania.',
            'erp_oauth — ciasteczko na czas logowania przez Google lub Discord (do 10 minut); chroni przed podstawieniem cudzego logowania.',
            'erpegownik.consent — Twój wybór dotyczący tej strony (zapisany na 12 miesięcy, potem zapytamy ponownie).',
            'Pamięć sesji przeglądarki, kasowana po zamknięciu karty — adres, na który wrócisz po zalogowaniu (erpegownik.next), bilet, który rozpoznaje Cię w pokoju z kośćmi (erpegownik.teamdice.token.…), oraz wybrana zakładka karty postaci (erpegownik.sub.…).',
          ],
          'Ustawienia, za zgodą — zapamiętujemy je na urządzeniu tylko wtedy, gdy klikniesz „Zapamiętuj moje ustawienia”:',
          [
            'erpegownik.lang — wybrany język; erpegownik.theme — motyw (jasny, ciemny, automatyczny).',
            'erpegownik.teamdice.recent, .character i .system — ostatnie pokoje z kośćmi, wpisana nazwa postaci i wybrany system rzutów.',
            'erpegownik:log:… — dziennik rzutów danej karty postaci (ostatnie 60 wpisów, tylko w Twojej przeglądarce).',
            'erpegownik.cardFilters — filtry listy „Moje karty”: system, kampania i wybrane tagi.',
            'erpegownik.guest.… — klucz, dzięki któremu jako gość możesz poprawić swój głos w ankiecie.',
          ],
          'Jeśli wybierzesz „Tylko niezbędne”, wszystko z drugiej listy działa nadal, ale trzymane jest wyłącznie w pamięci otwartej strony i znika po jej zamknięciu lub odświeżeniu; to, co wcześniej zapisano na urządzeniu, jest wtedy kasowane. Wybór zmienisz w każdej chwili w stopce („Ustawienia cookies”) albo usuwając dane strony w przeglądarce.',
        ],
      },
      {
        id: 'bezpieczenstwo',
        title: '8. Bezpieczeństwo',
        blocks: [
          'Hasła przechowujemy wyłącznie jako skróty (scrypt), a klucze sesji, aktywacji i resetu hasła jako skróty SHA-256. Połączenie z serwisem powinno być szyfrowane (HTTPS). Cudze dane, do których nie masz dostępu, zachowują się tak, jakby ich nie było. Żaden system nie jest idealny: o podejrzeniu naruszenia bezpieczeństwa konta napisz na adres kontaktowy.',
        ],
      },
      {
        id: 'wiek',
        title: '9. Wiek',
        blocks: ['Serwis jest dla osób, które ukończyły 16 lat. Jeśli dowiemy się, że konto założyła młodsza osoba, możemy je usunąć.'],
      },
      {
        id: 'zmiany',
        title: '10. Zmiany tej polityki',
        blocks: [
          'Jeśli zmieni się to, co i po co zapisujemy, zmienimy ten tekst i datę obowiązywania u góry strony. O istotnych zmianach poinformujemy w serwisie. Poprzednie wersje można znaleźć w historii zmian projektu na https://github.com/RadzuPL/erpegownik.',
        ],
      },
    ],
  };
}

function privacyEn(who: string, mail: string, processors: string[]): LegalDoc {
  return {
    title: 'Privacy policy',
    intro: 'Here we describe what data Erpegownik collects, why, who can see it, how long we keep it and what your rights are. We write it the way it really works.',
    sections: [
      {
        id: 'who',
        title: '1. Who is responsible for your data',
        blocks: [
          `The controller of personal data in the sense of the GDPR (Regulation 2016/679) is ${who} (the Administrator). Contact for personal data and the service: ${mail}.`,
          'Erpegownik is a service for tabletop role-playing groups: a diary of sessions and campaigns with a calendar, date polls, sign-ups for sessions, statistics, character sheets, dice rolls and dice rooms. The code of the application is open, but this policy covers only this installation, run by the Administrator.',
        ],
      },
      {
        id: 'data',
        title: '2. What data we process and why',
        blocks: [
          'We process only what the service needs to work. Giving an e-mail address and a password (or signing in with Google or Discord) is voluntary, but without it an account cannot be created. You give the rest if you want to use the feature in question.',
          [
            'Account — e-mail address, a hash of the password (we never know or keep the password itself), a display name (optional, needed for friends and for joining campaigns), your language, the dates the account was created and activated, account settings (such as whether others can find you by name, and how tall you made the text boxes of your sheets, so that they look the same on every device). Purpose: creating and running the account and signing in. Basis: the contract for using the service (Art. 6(1)(b) GDPR).',
            'Signing in with Google or Discord — the identifier of your account at the provider and its verified e-mail address. The name from Google is not stored. The picture from Google or Discord is fetched and kept as the picture of the account only when this sign-in makes the account or when you ask for it with a button on the Account page (see “Your content”). When Discord is only linked to an account (for rolls to Discord) we store just the Discord identifier. The access tokens of these services are thrown away at once. Basis: Art. 6(1)(b) GDPR.',
            'Sign-in (sessions) — a hash of a random session key, the dates it started and expires, and the name of the browser (User-Agent). Purpose: keeping you signed in and the security of the account. Basis: Art. 6(1)(b) and (f) GDPR (legitimate interest: protecting the account and the service).',
            'Your content — sessions, campaigns, game systems, participants (accounts or names typed in by hand), dates, notes, date polls and votes, sign-ups for sessions, marks of absence from a session, rolls you send to the log of a campaign (the name of the character, your name, the result and the time; the people of that campaign see them, we keep up to 300 latest rolls of a session and none longer than 180 days), the picture of your account (uploaded and cropped by you, or fetched from the sign-in provider; it is seen by the people who also see your name: those of your campaigns and sessions, your friends, the administrator), character sheets (values, settings, notes, the picture of a character, your tags of sheets, which only you see; if you make a link to a view of a sheet yourself, anybody who has the link sees the sheet read only, without the notes and the settings, with the picture of the character: an "always current" link shows it as it is, a "snapshot" link as it was when the link was made or last refreshed, and until you turn the link off we also keep a copy of the typed values of the snapshot; when a game master puts a card of theirs into a campaign as its shared card, for example a headquarters, every member of that campaign reads all of it and may change its values, but not its notes, settings or picture, and the card stays with its owner), friends, invitations, notifications. Purpose: providing the service you choose. Basis: Art. 6(1)(b) GDPR. We store exactly what you type: dates and times without time zones, with no guessing and nothing added from other sources.',
            'Guests in a date poll (no account) — the name given, the votes and a hash of a key that lets you correct your vote later. Purpose: making voting possible. Basis: Art. 6(1)(b) GDPR. Guest votes are deleted 30 days after the poll is closed.',
            'E-mail — we send only messages about the account: the activation link and the link for setting a new password. No newsletters, no ads. The messages carry no pictures loaded from elsewhere, so nothing tells anyone that a message was opened. Basis: Art. 6(1)(b) GDPR.',
            'Team dice rooms — the name of the room, the rolls (the last 100), the character name typed with a roll and, if you are signed in, the display name of the account. People in that room see it. Rooms exist only in the memory of the server: they never reach the database, they are gone when the server restarts, and an empty room after 2 hours. Basis: Art. 6(1)(b) GDPR.',
            'AI agents — if you make a token on the page “AI agents”, we store its name, its SHA-256 hash (we do not know the token itself once it has been shown), its first characters so that you can tell it apart, its permissions, the dates it was made, expires and was last used, and a short log of what the agent wrote to the account (the last 200 entries, visible only to you). An agent you give a token to works on your account and sees your data as you do; you choose the agent’s program and you are responsible for whom you trust with it — what the agent reads goes to its provider. You can revoke the token at any time, and an import made by an agent can be taken back. Basis: Art. 6(1)(b) GDPR.',
            'Rolls to Discord — if you link Discord to the account and choose a channel, the server posts the result of a roll there (with the character name) under your name and with your picture. We store the chosen server and channel. The message lands in your channel and its members can see it; from then on Discord is responsible for it. Basis: Art. 6(1)(b) GDPR.',
            'Safeguards and server logs — an IP address is used only briefly, in the memory of the server, to limit the number of requests (protection against abuse) and does not reach the database. The server log holds, among other things, error messages with the address that was requested and the reasons why a sign-in with Google or Discord failed. When the service has no e-mail configured, the recipient address and the subject of a message go to this log. Basis: Art. 6(1)(f) GDPR (security and running the service).',
          ],
          'We do not collect special categories of data and do not ask for them. If you type them into your own notes, they stay in your content and the same rules apply to them.',
        ],
      },
      {
        id: 'see',
        title: '3. Who sees your data',
        blocks: [
          [
            'Other users — see your display name, and your content only where you share it: as a participant of a session or a member of a campaign, a person with the link to a poll or sign-ups, a friend. Users never see another person’s e-mail address. The link to a poll, sign-ups or an invitation works like a key: anyone who has it can open what it opens.',
            'The administrator of the service — sees e-mail addresses and the list of accounts and can look at character sheets (without their notes). They cannot see other people’s diary of sessions or campaigns.',
            'The game master of a campaign or a session — sees the sheets of the players pinned to their campaign or brought to their session (without notes) and may write announcements there. The game master of a campaign is its owner, when they have the GM role there, or a member the owner gave the GM role. The game master of a session is its organiser, when they have the GM role there, or an account the organiser names a GM of the session. The owner can hand a campaign over to another member, but only with that member\u2019s agreement: the campaign, its sessions (with their notes) and its polls then belong to the new owner, and the former owner stays in it as a player and can still see them.',
            'A player of the same campaign or session — sees the basics of another player\u2019s sheet (the section with the name of the character, the player, the age and the archetype, and the picture), never the rest of the sheet or its notes.',
            'A visitor without an account — sees the public list of open sessions (the number of places and the name of the organiser, never the names of those signed up) and the News.',
          ],
        ],
      },
      {
        id: 'recipients',
        title: '4. Who we pass data to',
        blocks: [
          'We do not sell data, there are no ads or profiling, and no decisions are made automatically. To run the service we use other parties, who may process data on our behalf or as separate controllers:',
          [
            'Hosting — the service runs on a server run by the Administrator.',
            ...processors,
            'Google and Discord (sign-in) — only if you use them: for signing in and, for Discord, for posting rolls. Their handling of data is described in their own privacy policies.',
          ],
          'Some of them may process data outside the European Economic Area (for example in the USA), on the safeguards the GDPR provides, such as standard contractual clauses or an adequacy decision (the Data Privacy Framework).',
          'Backups — the Administrator may make copies of the database. Data deleted from the service can remain in such copies for some time, but is not restored into the running service without need.',
        ],
      },
      {
        id: 'time',
        title: '5. How long we keep data',
        blocks: [
          [
            'The account and your content — until the account is deleted (the Account page, "Delete account"). Then we delete your data, and your name in entries that others see (for example in the list of participants of somebody else’s session) is replaced with "deleted user".',
            'Sessions — until they expire (30 days after signing in by default) or you sign out; expired ones are cleaned every hour.',
            'An account whose e-mail address was never confirmed — deleted 7 days after it was made (it holds nothing, since nobody can sign in to it).',
            'The activation link is valid for 24 hours, the link for a new password for 1 hour, an invitation from a friend for 14 days. Used and expired tokens are cleaned.',
            'Guest votes in a poll — 30 days after the poll is closed.',
            'Rolls in a campaign log — up to 300 latest rolls of a session and none older than 180 days; they also go with the session or the campaign.',
            'Read notifications — 90 days after they were read.',
            'Dice rooms — in the memory of the server: an empty room is gone after 2 hours, and a person who closed the page is forgotten after 5 minutes.',
          ],
        ],
      },
      {
        id: 'rights',
        title: '6. Your rights',
        blocks: [
          'You have the right of access to your data, to have it corrected, deleted, restricted, ported, and to object to processing based on legitimate interest (Art. 15–21 GDPR). You can withdraw the consent to remember settings in the browser at any time ("Cookie settings" in the footer); withdrawing does not affect the lawfulness of what was done before.',
          [
            'Download your data — Account, "Download your data": one JSON file with your data, without the password, without links that work like keys and without other people’s e-mail addresses.',
            'Delete the account — Account, "Delete account". An account with a password is confirmed with the password, an account that only has Google or Discord with its e-mail address.',
            'Correction — you can change the e-mail address and the display name on the Account page; for anything else write to the contact address.',
            'Visibility — whether others can find you by name is your own setting (by default they cannot).',
          ],
          `For anything about your data write to ${mail}. You also have the right to lodge a complaint with the President of the Personal Data Protection Office in Poland (UODO, ul. Stawki 2, 00-193 Warsaw, https://uodo.gov.pl) or with the authority of your own country.`,
        ],
      },
      {
        id: 'cookies',
        title: '7. Cookies and browser storage',
        blocks: [
          'We use no ads, no analytics, no tracking pixels and no scripts or fonts from other servers. What we write in your browser falls into two parts.',
          'Necessary, no consent needed — without them the service could not do what you ask of it:',
          [
            'erp_session — the cookie that keeps you signed in (HttpOnly, SameSite=Lax, and Secure on HTTPS); valid for up to 30 days or until you sign out.',
            'erp_oauth — a cookie for the time of signing in with Google or Discord (up to 10 minutes); it stops somebody else’s sign-in from being slipped in.',
            'erpegownik.consent — your choice on this page (kept for 12 months, then we ask again).',
            'Browser session storage, cleared when the tab is closed — the address you return to after signing in (erpegownik.next), the ticket that recognises you in a dice room (erpegownik.teamdice.token.…) and the chosen tab of a character sheet (erpegownik.sub.…).',
          ],
          'Settings, with consent — we remember them on the device only if you click "Remember my settings":',
          [
            'erpegownik.lang — the language; erpegownik.theme — the theme (light, dark, automatic).',
            'erpegownik.teamdice.recent, .character and .system — the recent dice rooms, the character name you typed and the chosen rolling system.',
            'erpegownik:log:… — the roll log of a character sheet (the last 60 entries, only in your browser).',
            'erpegownik.cardFilters — the filters of “My sheets”: system, campaign and the chosen tags.',
            'erpegownik.guest.… — the key with which, as a guest, you can correct your vote in a poll.',
          ],
          'If you choose "Necessary only", everything on the second list still works, but it is kept only in the memory of the open page and is gone when it is closed or reloaded; what had been saved on the device before is then deleted. You can change the choice at any time in the footer ("Cookie settings") or by clearing the site data in your browser.',
        ],
      },
      {
        id: 'security',
        title: '8. Security',
        blocks: [
          'Passwords are stored only as hashes (scrypt), and the session, activation and reset keys as SHA-256 hashes. The connection to the service should be encrypted (HTTPS). Other people’s data that you may not see behaves as if it did not exist. No system is perfect: if you suspect a breach of your account, write to the contact address.',
        ],
      },
      {
        id: 'age',
        title: '9. Age',
        blocks: ['The service is for people who are at least 16 years old. If we learn that an account was made by a younger person, we may delete it.'],
      },
      {
        id: 'changes',
        title: '10. Changes to this policy',
        blocks: [
          'If what we store, or why, changes, we change this text and the date at the top of the page. We will announce important changes in the service. Earlier versions can be found in the history of the project at https://github.com/RadzuPL/erpegownik.',
        ],
      },
    ],
  };
}

function termsPl(who: string, mail: string): LegalDoc {
  return {
    title: 'Regulamin',
    intro: 'Zasady korzystania z serwisu Erpegownik. Prosto i krótko: o tym, co oferujemy, czego oczekujemy od Ciebie i jak się rozstać, gdyby przyszło do tego.',
    sections: [
      {
        id: 'ogolne',
        title: '1. Postanowienia ogólne',
        blocks: [
          [
            `Serwis Erpegownik (dalej: Serwis) prowadzi ${who} (dalej: Usługodawca). Kontakt: ${mail}.`,
            'Regulamin określa zasady korzystania z Serwisu i jest regulaminem w rozumieniu art. 8 ustawy z 18 lipca 2002 r. o świadczeniu usług drogą elektroniczną. Jest dostępny na stronie /terms, można go w każdej chwili przeczytać, wydrukować i zapisać.',
            'Korzystanie z Serwisu jest bezpłatne.',
            'Użytkownikiem jest każda osoba, która korzysta z Serwisu, z kontem lub bez niego. Zasady przetwarzania danych osobowych opisuje Polityka prywatności (/privacy).',
          ],
        ],
      },
      {
        id: 'uslugi',
        title: '2. Co oferuje Serwis',
        blocks: [
          'Serwis jest narzędziem dla grup grających w gry fabularne. Zakres usług:',
          [
            'dziennik sesji i kampanii z kalendarzem, uczestnikami i notatkami oraz eksportem kalendarza (.ics);',
            'ankiety terminów (także dla osób bez konta, przez link) i otwarte zapisy na sesje z listą oczekujących;',
            'statystyki rocznych sesji, liczone na bieżąco z tego, co wpiszesz;',
            'znajomi, zaproszenia do kampanii i sesji, powiadomienia;',
            'karty postaci kilku systemów gier z rzutami kośćmi, wysyłaniem rzutów na wybrany kanał Discorda, wersją do druku oraz eksportem i importem karty;',
            'pokoje z kośćmi drużynowymi, z których można korzystać bez konta;',
            'eksport wszystkich swoich danych do pliku.',
          ],
          'Część usług (pokoje z kośćmi, głosowanie w ankiecie przez link, lista otwartych sesji, Nowości) działa bez konta, reszta wymaga konta. Serwis jest narzędziem pomocniczym: nie zawiera podręczników systemów gier ani ich nie zastępuje. Nazwy gier i systemów należą do ich właścicieli i są używane wyłącznie informacyjnie; Serwis nie jest z nimi powiązany ani przez nich zatwierdzony.',
        ],
      },
      {
        id: 'wymagania',
        title: '3. Wymagania techniczne',
        blocks: [
          'Do korzystania z Serwisu potrzebna jest aktualna przeglądarka internetowa z włączoną obsługą JavaScriptu i ciasteczek niezbędnych do logowania oraz dostęp do Internetu. Do założenia konta z hasłem potrzebny jest działający adres e-mail, na który przyjdzie link aktywacyjny (gdy poczta w Serwisie jest wyłączona, konto aktywuje administrator).',
        ],
      },
      {
        id: 'konto',
        title: '4. Konto',
        blocks: [
          [
            'Konto zakładasz przez rejestrację (adres e-mail i hasło) albo logując się przez Google lub Discord. Konto z hasłem jest aktywne po kliknięciu linku z e-maila lub po aktywacji przez administratora.',
            'Z Serwisu mogą korzystać osoby, które ukończyły 16 lat.',
            'Podaj prawdziwy, własny adres e-mail i dbaj o to, by hasło miało co najmniej 10 znaków i było znane tylko Tobie. Usługodawca nigdy nie prosi o hasło.',
            'Nazwa wyświetlana jest widoczna dla innych i nie może podszywać się pod inną osobę. Dwie osoby nie mogą mieć tej samej nazwy.',
            'Masz jedno konto. Za to, co dzieje się na koncie, odpowiadasz Ty, więc nie udostępniaj go innym.',
            'Umowa o świadczenie usługi drogą elektroniczną (prowadzenie konta) zostaje zawarta z chwilą założenia konta i trwa bezterminowo, do czasu jej rozwiązania w sposób opisany niżej.',
          ],
        ],
      },
      {
        id: 'zasady',
        title: '5. Zasady korzystania',
        blocks: [
          'Korzystając z Serwisu, nie wolno Ci:',
          [
            'wprowadzać ani udostępniać treści bezprawnych, w tym naruszających prawa autorskie lub dobra osobiste innych osób, obraźliwych, nękających lub szerzących nienawiść;',
            'wpisywać cudzych danych osobowych (poza imionami uczestników Twoich sesji) bez podstawy do tego;',
            'podszywać się pod inną osobę, w tym w nazwie wyświetlanej i nazwie postaci;',
            'obchodzić zabezpieczeń, zakłócać pracy Serwisu, zasypywać go żądaniami (limity są po to, by Serwis działał dla wszystkich), pobierać z niego danych hurtowo ani wysyłać spamu przez zaproszenia i powiadomienia;',
            'wykorzystywać pokoi z kośćmi, kanałów Discorda ani innych funkcji do działań sprzecznych z prawem lub z regulaminem Discorda.',
          ],
          'Treści, które wprowadzasz (sesje, notatki, karty postaci, obrazki), pozostają Twoje. Udzielasz Usługodawcy nieodpłatnej, niewyłącznej licencji w zakresie potrzebnym do działania Serwisu: przechowywania ich i pokazywania Tobie oraz osobom, którym je udostępnisz. Licencja wygasa wraz z usunięciem treści lub konta. Odpowiadasz za to, że masz prawo do treści, które wprowadzasz.',
        ],
      },
      {
        id: 'udostepnianie',
        title: '6. Udostępnianie i linki',
        blocks: [
          'Link do ankiety, zapisów lub zaproszenia działa jak klucz: kto go ma, wejdzie. Wysyłaj go tylko tym, którym chcesz dać dostęp. Co widzą inni użytkownicy, opisuje Polityka prywatności. Zaproszenie do znajomych lub kampanii nie jest zgodą na nic poza tym, co w nim napisano.',
        ],
      },
      {
        id: 'integracje',
        title: '7. Google, Discord i rzuty na Discord',
        blocks: [
          'Logowanie przez Google lub Discord oraz wysyłanie rzutów na Discord odbywa się przez usługi tych firm i podlega także ich regulaminom. Wskazując serwer i kanał Discorda, potwierdzasz, że wolno Ci tam pisać; wynik rzutu będzie widoczny dla członków kanału. Bot sprawdza Twoje uprawnienia na serwerze; gdy ich nie masz, rzut zostaje policzony, ale nie jest wysyłany.',
        ],
      },
      {
        id: 'odpowiedzialnosc',
        title: '8. Dostępność i odpowiedzialność',
        blocks: [
          [
            'Serwis działa „tak, jak jest”. Jest rozwijany na bieżąco, więc mogą zdarzać się przerwy, aktualizacje i zmiany funkcji; nie obiecujemy dostępności bez przerw.',
            'Zadbaj o własne kopie tego, na czym Ci zależy: w każdej chwili możesz pobrać swoje dane (Konto, „Pobierz swoje dane”) i wyeksportować kartę postaci.',
            'Rzuty kośćmi są losowane algorytmem w Serwisie lub w Twojej przeglądarce. Zasady gier zapisane w szablonach kart są pomocą, a nie źródłem prawdy: ostatnie słowo ma podręcznik i prowadzący.',
            'Usługodawca odpowiada za szkody na zasadach ogólnych, jednak w dozwolonym przez prawo zakresie nie odpowiada za utratę danych i korzyści ani za szkody wynikłe z przerw w działaniu Serwisu, usług Google, Discorda i innych podmiotów trzecich oraz z udostępnienia przez Ciebie linku lub hasła innym osobom. Postanowienie to nie wyłącza ani nie ogranicza odpowiedzialności, której z mocy prawa wyłączyć nie można, w szczególności wobec konsumentów.',
          ],
        ],
      },
      {
        id: 'blokada',
        title: '9. Blokada konta',
        blocks: [
          'Jeśli naruszysz Regulamin, administrator może usunąć sporne treści, zablokować konto lub je usunąć, a przy poważnych naruszeniach zrobić to od razu. Jeśli to możliwe, najpierw napiszemy, o co chodzi. Od decyzji możesz się odwołać, pisząc na adres kontaktowy.',
        ],
      },
      {
        id: 'rozwiazanie',
        title: '10. Usunięcie konta i zakończenie umowy',
        blocks: [
          [
            'Możesz w każdej chwili usunąć konto na stronie Konto („Usuwanie konta”). To rozwiązuje umowę. Usuwamy wtedy Twoje dane, a Twoje imię we wpisach widocznych dla innych zastępujemy oznaczeniem „deleted user”. Operacji nie można cofnąć. Ostatnie aktywne konto administratora nie może zostać usunięte.',
            'Usługodawca może rozwiązać umowę z ważnych powodów: poważnego lub powtarzającego się naruszenia Regulaminu albo zakończenia prowadzenia Serwisu. W takim przypadku powiadomi o tym z odpowiednim wyprzedzeniem, o ile to możliwe, tak by można było pobrać swoje dane.',
          ],
        ],
      },
      {
        id: 'reklamacje',
        title: '11. Reklamacje',
        blocks: [
          `Uwagi i reklamacje dotyczące Serwisu wysyłaj na ${mail}. Opisz, co się stało, i podaj adres e-mail konta, żebyśmy mogli sprawdzić sprawę. Odpowiemy możliwie szybko, zwykle w ciągu 14 dni.`,
          'Jeśli jesteś konsumentem, możesz też skorzystać z pozasądowych sposobów rozstrzygania sporów, na przykład zwrócić się do powiatowego (miejskiego) rzecznika konsumentów albo do Urzędu Ochrony Konkurencji i Konsumentów (https://uokik.gov.pl).',
        ],
      },
      {
        id: 'zagrozenia',
        title: '12. Zagrożenia związane z korzystaniem z Internetu',
        blocks: [
          'Korzystanie z usług drogą elektroniczną wiąże się z zagrożeniami, takimi jak złośliwe oprogramowanie czy wyłudzanie haseł. Aktualizuj przeglądarkę, nie używaj tego samego hasła w kilku miejscach, sprawdzaj adres strony przed zalogowaniem i nie podawaj hasła nikomu, także osobom podającym się za Usługodawcę.',
        ],
      },
      {
        id: 'zmiany',
        title: '13. Zmiany Regulaminu',
        blocks: [
          'Regulamin możemy zmienić z ważnych powodów, takich jak nowe funkcje, zmiana przepisów albo wymogi bezpieczeństwa. O zmianie poinformujemy w Serwisie z odpowiednim wyprzedzeniem; nowa wersja obowiązuje od daty podanej u góry strony. Jeśli zmiana Ci nie odpowiada, możesz usunąć konto przed jej wejściem w życie. Dalsze korzystanie z Serwisu po tej dacie oznacza zgodę na nowy tekst.',
        ],
      },
      {
        id: 'koncowe',
        title: '14. Postanowienia końcowe',
        blocks: [
          'Do umowy stosuje się prawo polskie; jeśli jesteś konsumentem mieszkającym w innym kraju, nie tracisz ochrony, którą daje Ci prawo Twojego kraju. Spory rozstrzygają sądy właściwe według przepisów ogólnych. Jeśli któreś postanowienie okaże się nieważne, pozostałe obowiązują dalej.',
        ],
      },
    ],
  };
}

function termsEn(who: string, mail: string): LegalDoc {
  return {
    title: 'Terms of service',
    intro: 'The rules for using Erpegownik. Short and plain: what we offer, what we expect from you and how to part ways should it come to that.',
    sections: [
      {
        id: 'general',
        title: '1. General',
        blocks: [
          [
            `The Erpegownik service (the Service) is run by ${who} (the Provider). Contact: ${mail}.`,
            'These terms set out the rules for using the Service and are terms of service in the sense of Art. 8 of the Polish Act of 18 July 2002 on the provision of services by electronic means. They are available at /terms and you can read, print and save them at any time.',
            'Using the Service is free of charge.',
            'A user is anybody who uses the Service, with an account or without. How personal data is handled is described in the Privacy policy (/privacy).',
          ],
        ],
      },
      {
        id: 'services',
        title: '2. What the Service offers',
        blocks: [
          'The Service is a toolkit for tabletop role-playing groups. The services are:',
          [
            'a diary of sessions and campaigns with a calendar, participants and notes, and a calendar export (.ics);',
            'date polls (also for people without an account, through a link) and open sign-ups for sessions with a waiting list;',
            'yearly statistics of sessions, computed on request from what you type;',
            'friends, invitations to campaigns and sessions, notifications;',
            'character sheets for several game systems with dice rolls, posting rolls to a Discord channel of your choice, a print version and export and import of a sheet;',
            'team dice rooms, which can be used without an account;',
            'export of all your data to a file.',
          ],
          'Some of the services (dice rooms, voting in a poll through a link, the list of open sessions, the News) work without an account; the rest need one. The Service is an aid: it does not contain the rulebooks of the game systems and does not replace them. The names of games and systems belong to their owners and are used for information only; the Service is not affiliated with them or endorsed by them.',
        ],
      },
      {
        id: 'technical',
        title: '3. Technical requirements',
        blocks: [
          'To use the Service you need a current web browser with JavaScript and the cookies necessary for signing in switched on, and access to the Internet. To create an account with a password you need a working e-mail address to which the activation link is sent (when e-mail is switched off in the Service, an administrator activates the account).',
        ],
      },
      {
        id: 'account',
        title: '4. Account',
        blocks: [
          [
            'You create an account by registering (an e-mail address and a password) or by signing in with Google or Discord. An account with a password is active after you click the link in the e-mail or after an administrator activates it.',
            'The Service is for people who are at least 16 years old.',
            'Give your own, real e-mail address and keep a password of at least 10 characters that only you know. The Provider never asks for your password.',
            'The display name is visible to others and must not pass you off as somebody else. Two people cannot have the same name.',
            'You have one account. You are responsible for what happens on it, so do not share it.',
            'The contract for the provision of a service by electronic means (keeping the account) is made when the account is created and lasts indefinitely, until it ends as described below.',
          ],
        ],
      },
      {
        id: 'rules',
        title: '5. Rules of use',
        blocks: [
          'When using the Service you must not:',
          [
            'enter or share unlawful content, including content that infringes the copyright or personal rights of others, or that is abusive, harassing or hateful;',
            'enter other people’s personal data (apart from the first names of the participants of your sessions) without a reason to;',
            'pass yourself off as somebody else, including in the display name and the name of a character;',
            'get around the safeguards, disturb the work of the Service, flood it with requests (the limits are there so that the Service works for everybody), download data from it in bulk or send spam through invitations and notifications;',
            'use dice rooms, Discord channels or any other feature for anything unlawful or against the rules of Discord.',
          ],
          'The content you enter (sessions, notes, character sheets, pictures) stays yours. You grant the Provider a free, non-exclusive licence to the extent needed to run the Service: to store it and show it to you and to those you share it with. The licence ends when the content or the account is deleted. You are responsible for having the right to the content you enter.',
        ],
      },
      {
        id: 'sharing',
        title: '6. Sharing and links',
        blocks: [
          'The link to a poll, sign-ups or an invitation works like a key: whoever has it gets in. Send it only to those you want to give access to. What other users see is described in the Privacy policy. An invitation to be friends or to join a campaign is not consent to anything beyond what it says.',
        ],
      },
      {
        id: 'integrations',
        title: '7. Google, Discord and rolls to Discord',
        blocks: [
          'Signing in with Google or Discord and posting rolls to Discord go through the services of those companies and are also subject to their terms. By choosing a Discord server and channel you confirm that you may write there; the result of a roll will be visible to the members of the channel. The bot checks your permissions on the server; when you have none, the roll still counts but is not posted.',
        ],
      },
      {
        id: 'liability',
        title: '8. Availability and liability',
        blocks: [
          [
            'The Service is provided "as is". It is developed continuously, so there can be breaks, updates and changes of features; we do not promise uninterrupted availability.',
            'Keep your own copies of what matters to you: at any time you can download your data (Account, "Download your data") and export a character sheet.',
            'Dice are rolled by an algorithm in the Service or in your browser. The game rules written into the sheet templates are an aid, not the source of truth: the rulebook and the game master have the last word.',
            'The Provider is liable for damage under the general rules but, to the extent the law allows, is not liable for the loss of data or profits, or for damage arising from interruptions of the Service, of Google, Discord and other third parties, or from you sharing a link or a password with others. This does not exclude or limit liability that cannot be excluded by law, in particular towards consumers.',
          ],
        ],
      },
      {
        id: 'blocking',
        title: '9. Blocking an account',
        blocks: [
          'If you breach the terms, an administrator may remove the content in question, block the account or delete it, and in serious cases do so at once. Where possible we will first tell you what the problem is. You can appeal against the decision by writing to the contact address.',
        ],
      },
      {
        id: 'ending',
        title: '10. Deleting the account and ending the contract',
        blocks: [
          [
            'You can delete the account at any time on the Account page ("Delete account"). That ends the contract. Your data is then deleted, and your name in entries visible to others is replaced with "deleted user". It cannot be undone. The last active administrator account cannot be deleted.',
            'The Provider may end the contract for important reasons: a serious or repeated breach of the terms, or the end of running the Service. In that case it will say so in good time where possible, so that you can download your data.',
          ],
        ],
      },
      {
        id: 'complaints',
        title: '11. Complaints',
        blocks: [
          `Send remarks and complaints about the Service to ${mail}. Describe what happened and give the e-mail address of your account so that we can look into it. We will answer as soon as we can, usually within 14 days.`,
          'If you are a consumer you may also use out-of-court ways of settling disputes, for example turn to a consumer ombudsman or the consumer protection authority of your country (in Poland the Office of Competition and Consumer Protection, https://uokik.gov.pl).',
        ],
      },
      {
        id: 'risks',
        title: '12. Risks of using the Internet',
        blocks: [
          'Using services by electronic means carries risks such as malware or phishing of passwords. Keep your browser up to date, do not use the same password in several places, check the address of the page before you sign in and give your password to nobody, including people who say they are the Provider.',
        ],
      },
      {
        id: 'changes',
        title: '13. Changes to the terms',
        blocks: [
          'We may change the terms for important reasons such as new features, a change of law or security requirements. We will announce a change in the Service in good time; the new version applies from the date at the top of the page. If the change does not suit you, you can delete the account before it takes effect. Continuing to use the Service after that date means you accept the new text.',
        ],
      },
      {
        id: 'final',
        title: '14. Final provisions',
        blocks: [
          'Polish law applies to the contract; if you are a consumer living in another country, you keep the protection your own country’s law gives you. Disputes are decided by the courts competent under the general rules. If a provision turns out to be invalid, the rest stays in force.',
        ],
      },
    ],
  };
}
