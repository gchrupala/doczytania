# Doczytania

Lista linków do przeczytania: artykuły, blogi, publikacje, wideo. Linki trafiają tu z innych aplikacji przez „Udostępnij”, z paska zakładek na komputerze albo przez wklejenie. Aplikacja rozpoznaje rodzaj linku, pozwala dodać tagi i notatkę, oznaczać przeczytane i szukać. Działa w przeglądarce telefonu i komputera, da się ją zainstalować (PWA) i działa bez internetu.

Adres: https://grzegorz.chrupala.me/doczytania/ (GitHub Pages; `gchrupala.github.io/doczytania/` przekierowuje tutaj).

## Co robi

- **Dodawanie.** Android: po instalacji Doczytania są na liście „Udostępnij” w każdej aplikacji. Komputer: przycisk „+ Doczytania” na pasku zakładek (instrukcja w ustawieniach) albo wklejenie linku w pole wyszukiwania. Po udostępnieniu otwiera się okno z tytułem, tagami i notatką; można je od razu zamknąć.
- **Książki z Open Library.** Wpisz w pole wyszukiwania tytuł albo autora i naciśnij „Szukaj książki”: aplikacja pokazuje książki z [Open Library](https://openlibrary.org) z okładką, autorem i rokiem pierwszego wydania. „Dodaj” zapisuje książkę (adres to jej strona w Open Library) od razu z okładką, autorem i ISBN; wydanie i tytuł są te, które najlepiej pasują do wpisanych słów, więc polski tytuł daje polskie wydanie. Nad wynikami można wybrać język wydania spośród języków ustawionych w ustawieniach („Książki”, na tym urządzeniu; na początek polski i języki przeglądarki); książka bez wydania w tym języku zostaje w wydaniu pasującym do wpisanych słów. Przy wynikach widać, czy książka (ten sam adres albo ten sam tytuł i autor) już jest na liście. Wpisane słowa trafiają do Open Library dopiero po naciśnięciu przycisku.
- **Opisy książek.** Dodana z Open Library książka od razu dostaje stamtąd opis dzieła (zwykle po angielsku, najwyżej ok. 1000 znaków); gdy Open Library nie odpowie, aplikacja pyta jeszcze raz po minucie i po pięciu. Jeśli Open Library nie ma opisu, akcja w repozytorium z danymi bierze go z Goodreads (po ISBN), a książki dodane linkiem do Goodreads dostają stamtąd cały opis. Na liście widać dwa wiersze opisu; dotknięcie rozwija cały. Brakujące opisy książek, które już są na liście, pobiera przycisk w ustawieniach („Książki”): do Open Library trafiają wtedy tytuły, autorzy i ISBN książek bez opisu (książki spoza Open Library szuka najpierw po ISBN, potem po tytule i autorze). Za brak opisu liczy się też sama liczba stron i wydawca albo ucięty początek opisu (tak przychodzą książki z Goodreads); liczba stron i wydawca zostają pod opisem. Przy długiej liście trwa to kilka minut (ok. 2–3 zapytania na książkę, po trzy naraz); można przerwać i później dokończyć. Open Library ma opis mniej więcej co drugiej książki; te bez opisu aplikacja pamięta na urządzeniu przez trzy miesiące i do tego czasu ich nie sprawdza. Opis zapisuje się w danych, więc widać go na innych urządzeniach. Książki dodane linkiem dostają opis strony od akcji GitHuba, jak inne linki.
- **Porządkowanie.** Rodzaj linku (artykuł, blog, publikacja, PDF, wideo, podcast, wpis, książka) aplikacja zgaduje z adresu; można go zmienić. Tagi wpisuje się ręcznie, a wcześniej użyte podpowiada. Ocenę (1–5 gwiazdek) ustawia się w edycji linku; ponowne dotknięcie wybranej gwiazdki ją usuwa. Tam też można zmienić datę przeczytania (domyślnie chwila oznaczenia). Zakładki „Do przeczytania”, „Przeczytane”, „Wszystkie” i filtry według rodzaju i tagu.
- **Szukanie.** Po tytule, adresie, opisie, autorze, tagach, notatce i początku tekstu strony; bez rozróżniania wielkich liter i polskich znaków („lodz” znajdzie „Łódź”). `#tag` w polu szukania zawęża do tagu.
- **PDF-y do czytania na telefonie.** Plik PDF można udostępnić do Doczytań (Android), dodać przyciskiem z kartką u góry albo przeciągnąć na listę (komputer). Z PDF-a, także z linku do PDF-a albo do arXiv, GitHub robi tekst, który dopasowuje się do szerokości ekranu (przycisk „Czytaj”). Tekst ma nagłówki, listy i tabele, a rysunki i tabele z PDF-a są w nim jako obrazki; wzory bywają zniekształcone. To samo ze stronami, które nie mają wersji na telefon (bez znacznika `viewport`): GitHub wyciąga z nich tekst artykułu z obrazkami. Raz otwarty działa bez internetu, a aplikacja pamięta, gdzie skończyło się czytanie. Wymaga synchronizacji.
- **Duplikaty.** Ten sam link dodany drugi raz (także z innymi parametrami śledzącymi, z `www.` albo bez) nie tworzy nowej pozycji, tylko wraca do „Do przeczytania”. Parametry śledzące (`utm_…`, `fbclid` itp.) są usuwane z adresu.

## Libreria

Libreria to Doczytania w innej szacie, jako domowa biblioteka: tylko książki, w kolorach mięty, beżu i złota, krojem EB Garamond. Włącza się ją w ustawieniach („Wygląd” → Libreria), osobno na każdym urządzeniu. Te same dane, ta sama synchronizacja i te same półki; książka dodana w Librerii jest w Doczytaniach (rodzaj „Książka”) i odwrotnie.

- **Dodawanie:** tytuł albo autor w polu wyszukiwania i „Szukaj książki” (albo Enter), jak wyżej. Wklejony link zapisuje się jako książka.
- **Polecane** (gwiazdki u góry albo pasek nad listą): książki z Open Library podobne do tych na liście. Aplikacja sprawdza w Open Library tematy Twoich książek (najwyżej 24: najwyżej ocenione, potem przeczytane i do przeczytania), składa z nich profil (5 gwiazdek waży najwięcej, 1–2 gwiazdki odsuwają podobne książki; książka z wieloma tematami w Open Library nie waży więcej niż inne), szuka książek pod tematami różnych książek z listy i pod ich autorami i układa je według zgodności z profilem i liczby czytelników, najwyżej 3 podobne do jednej książki, zanim przyjdzie kolej na inne. Polecana książka musi mieć z Twoją co najmniej dwa wspólne tematy, w tym jeden konkretny (nie „Families”, „History” czy „Diaries”), albo tego samego autora; powieść łączy się z powieścią, literatura faktu z literaturą faktu, a książka dla dzieci z książką dla dzieci (szkolny pamiętnik może więc przyjść jako podobny do „Mikołajka” z listy, ale nie do reportażu o wojnie). Pod wynikami widać, dla ilu książek Open Library zna tematy. Przy każdej widać, do czego jest podobna i jakie tematy łączą. „Chcę przeczytać” dodaje ją do przeczytania, „Przeczytana” od razu pyta o ocenę, krzyżyk ją odrzuca: nie wróci, także na innych urządzeniach. „Szukaj innych” losuje część tematów od nowa. Można zawęzić do książek wydanych w jednym z języków z ustawień.
- **Z których książek polecać:** „Z książek” u góry polecanych: wszystkich, dodanych albo przeczytanych (suwak: od ostatniego tygodnia do 5 lat albo kiedykolwiek), z oceną co najmniej 3, 4 albo 5 i z wybranym tagiem. Wtedy profil i podobieństwa biorą się tylko z tych książek. Wybór zostaje na urządzeniu.
- **Podobne do jednej książki:** „Podobne książki” w edycji książki.
- **Polecane przez model językowy:** z własnym kluczem API (Ustawienia → „Model językowy” → „Dodaj klucz API”) książki może dobierać Mistral (Mistral 5 Flash; klucz na [console.mistral.ai](https://console.mistral.ai/api-keys)) albo Claude (Opus, Sonnet albo Haiku; klucz na [platform.claude.com](https://platform.claude.com/settings/keys)): „Szuka: Mistral” (albo „Claude”) u góry polecanych. Model dostaje tytuły, autorów, stan i oceny wybranych książek (bez notatek i bez książek z tagiem `#prywatne`) i przy każdej poleconej pisze jednym zdaniem, co ją łączy z Twoimi. Każdą poleconą książkę aplikacja szuka potem w Open Library (z językiem wydania, jeśli wybrany); pokazuje tylko znalezione, których nie ma na liście ani wśród odrzuconych. Pod wynikami widać model, czas i koszt szukania. Mistral przed odpowiedzią rozumuje (aplikacja prosi o krótkie rozumowanie) i odpowiada zwykle po 15–35 sekundach. Zmiana filtra albo języka nie pyta modelu sama, bo każde zapytanie kosztuje; „Szukaj innych” pomija to, co model już polecił. Klucz zostaje na urządzeniu (nie trafia do danych, kopii ani synchronizacji), a sprawdzany jest przy zapisie bezpłatnym zapytaniem o listę modeli (u Mistrala też, czy model jest na koncie). Warto ustawić na koncie u dostawcy limit wydatków. Przy włączonej synchronizacji każde zapytanie do modelu i jego odpowiedź (bez klucza), czasy i to, co stało się z każdą poleconą książką, zapisują się w repozytorium z danymi w `<osoba>/doczytania-llm/`.
- **W wyglądzie Doczytania** polecenia też działają, gdy na liście są książki: gwiazdki u góry, pasek nad listą po wybraniu filtra „Książki” i „Podobne książki” w edycji książki. Profil i polecenia są te same.
- Do Open Library trafiają tytuły i autorzy książek z listy, a potem tematy i autorzy, dopiero po naciśnięciu przycisku. Tematy książek i ostatnie polecenia zostają na urządzeniu; odrzucone książki są w danych (`dismissed`), żeby każde urządzenie o nich wiedziało.

## Półki

Półka to zapisany wybór linków: rodzaj (domyślnie książki), stan (przeczytane, do przeczytania, wszystkie) i tagi, które link musi mieć. Półki zakłada się w ustawieniach. Publiczną półkę widzi każdy, kto ma link, bez logowania, np.:

`https://grzegorz.chrupala.me/doczytania/polka/grzegorz/przeczytane-ksiazki/`

Strona pokazuje okładkę (książki), tytuł, autora, rok, opis i datę przeczytania, a ocenę i notatki (np. recenzje z Goodreads) tylko wtedy, gdy półka ma włączone „Pokaż oceny i notatki”. Tagi, pliki PDF i teksty do czytania nie trafiają na półkę. Linki z tagiem `prywatne` nie trafiają na żadną półkę.

Jak to działa: po każdej synchronizacji aplikacja zapisuje pliki publicznych półek w publicznym repozytorium, na osobnej gałęzi `shelves` (domyślnie w tym repozytorium): `<imię>/<półka>.json`. `polka.html` czyta je z raw.githubusercontent.com, więc zmiany widać po kilku minutach (pamięć podręczna GitHuba). Token z synchronizacji musi mieć także to repozytorium z uprawnieniem „Contents: Read and write” (ustawienia tokena → Repository access). Gałąź `shelves` aplikacja zakłada sama. Gałąź nie ma historii: każda publikacja zastępuje ją jednym nowym commitem, więc to, co zniknie z półki, znika też z repozytorium (GitHub może jeszcze przez jakiś czas pokazywać stary commit pod jego identyfikatorem). Foldery innych osób na tej gałęzi i pozostałe gałęzie zostają bez zmian.

Strony statyczne: workflow `.github/workflows/pages.yml` buduje stronę aplikacji razem z gotową stroną HTML każdej opublikowanej półki, `polka/<imię>/<półka>/` (np. `https://grzegorz.chrupala.me/doczytania/polka/grzegorz/przeczytane-ksiazki/`). Taką stronę przeczyta też program bez JavaScriptu (wyszukiwarki, podglądy linków, asystenci AI); w przeglądarce strona i tak wczytuje najnowszy plik półki i ma wyszukiwanie. Po publikacji aplikacja prosi repozytorium o ponowne zbudowanie strony (zdarzenie `doczytania-shelves`). Workflow publikuje tylko wtedy, gdy w ustawieniach repozytorium Pages bierze stronę z GitHub Actions (Settings → Pages → Build and deployment → Source: GitHub Actions).

## Synchronizacja z GitHubem

Tak jak w Myo: dane trafiają do pliku `<imię>/doczytania.json` w prywatnym repozytorium (domyślnie `gchrupala/app-data`), przez API GitHuba i token fine-grained z uprawnieniem „Contents: Read and write”. Wystarczy ten sam token co w Myo; na tym samym urządzeniu formularz sam go podpowiada. Folder z imienia powstaje tak samo jak w Myo i MaxApki.

Aplikacja synchronizuje po otwarciu, po powrocie do niej, kilka sekund po zmianie i po odzyskaniu internetu. Linki z kilku urządzeń się sumują, przy zmianach tego samego linku wygrywa nowsza, usunięte zostają usunięte.

### Opisy stron

Przeglądarka nie może pobierać cudzych stron (blokada CORS), więc tytuł, opis, autora, liczbę słów (czas czytania) i początek tekstu pobiera GitHub Action w repozytorium z danymi: `.github/workflows/doczytania-metadata.yml` w `app-data`. Uruchamia się po każdej synchronizacji i raz dziennie (ponowne próby nieudanych stron). Używa [trafilatura](https://github.com/adbar/trafilatura) do stron i pypdf do PDF-ów. Wynik zapisuje w polu `meta` linku; aplikacja ma go po następnej synchronizacji (sama sprawdza kilka razy w ciągu kilku minut po dodaniu linku). Bez tej akcji aplikacja działa, tylko bez opisów.

### Tekst z PDF-ów i stron bez wersji na telefon

Ta sama akcja zamienia PDF-y na tekst do czytania ([pymupdf4llm](https://github.com/pymupdf/pymupdf4llm), Markdown): pliki dodane w aplikacji, linki do PDF-ów i linki do arXiv. Strony bez `<meta name="viewport">` dostają `meta.mobile: false` i tekst artykułu wyciągnięty przez trafilatura (jeśli na stronie jest artykuł, a nie same menu). Pliki leżą obok danych:

- `<imię>/doczytania/<id>.pdf`: plik wysłany z aplikacji (najpierw plik, potem dane, więc akcja widzi oba),
- `<imię>/doczytania/<id>.md`: tekst; ścieżka, liczba słów i stron są w `meta.reflow` linku,
- `<imię>/doczytania/<id>.figures/`: obrazki tekstu, najwyżej 1000 px szerokości, JPEG albo PNG, z rozmiarem w nazwie (`p8-figure-3-1000x1420.jpg`). Rysunki i tabele z PDF-ów wycina [paperreader](https://github.com/gchrupala/reader) (od podpisu w górę albo w dół); obrazki ze stron akcja pobiera.

Aplikacja pobiera tekst przez API GitHuba przy pierwszym otwarciu, a obrazki, gdy zbliżają się do ekranu, i trzyma je w pamięci przeglądarki. Po usunięciu linku akcja usuwa też jego pliki.

## GitHub Pages

Settings → Pages → „Deploy from a branch”, gałąź z kodem i katalog `/ (root)`.

## Praca nad kodem

```sh
npm start   # serwer lokalny na http://localhost:8080
npm test    # testy logiki (Node 18+)
```

| Plik | Co zawiera |
| --- | --- |
| `index.html`, `styles.css` | strona i wygląd (jasny i ciemny motyw) |
| `libreria.css` | wygląd Librerii, tylko pod `<html data-skin="libreria">` (wybór w ustawieniach) |
| `fonts/` | EB Garamond (zmienna grubość, łacina i łacina rozszerzona), licencja SIL OFL w `fonts/OFL.txt` |
| `manifest.webmanifest` | instalacja i `share_target` (odbieranie udostępnień na Androidzie) |
| `js/store.js` | model danych: dodawanie, adresy, rodzaje, tagi, wyszukiwanie, łączenie kopii, książki z Open Library i polecanie podobnych |
| `js/sync.js` | synchronizacja z plikiem w repozytorium GitHub, wysyłanie PDF-ów, pobieranie tekstów i publikowanie półek |
| `js/reader.js` | Markdown → HTML w widoku czytania (tylko to, co pisze pymupdf4llm; reszta jest escapowana) |
| `polka.html`, `js/polka.js` | publiczna strona półki (czyta pliki z gałęzi `shelves`) |
| `js/shelf-view.js` | HTML półki, wspólny dla `polka.js` i stron statycznych |
| `tools/build-site.mjs`, `.github/workflows/pages.yml` | strony statyczne półek i publikacja strony na GitHub Pages |
| `js/app.js` | widoki i obsługa zdarzeń |
| `sw.js` | praca bez internetu, odbieranie udostępnionych plików |
| `test/` | testy `node --test` dla `store.js`, `sync.js` i `reader.js` |

## Ograniczenia

- Strony za logowaniem lub blokujące serwery (część serwisów informacyjnych, X/Twitter) nie dadzą opisu; zostaje adres i tytuł z udostępnienia.
- Synchronizacja nie działa w podglądzie na claude.ai (blokada połączeń z GitHubem).
- Tekst z PDF-a: wzory i kolumny tabel bywają zniekształcone (dokładne są na obrazkach tabel). Rysunek, którego obszaru paperreader nie znajdzie, jest pokazany jako cała strona. Skany bez warstwy tekstowej nie dadzą tekstu (akcja nie robi OCR). Pliki do 40 MB; zostają w repozytorium z danymi.
- Odbieranie plików PDF z „Udostępnij” na Androidzie działa po aktualizacji zainstalowanej aplikacji przez Chrome (zwykle w ciągu doby); można też odinstalować i zainstalować ją ponownie.
