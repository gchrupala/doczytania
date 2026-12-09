# Doczytania

Aplikacja webowa (PWA) do zbierania linków do przeczytania. Statyczne pliki w katalogu głównym, bez zależności i bez budowania. Wzorowana na Myo (gchrupala/myo): ta sama synchronizacja i ten sam układ plików.

- `js/store.js`: model danych i logika (adresy, rodzaje, tagi, wyszukiwanie, `mergeDocs`). Czysta logika bez DOM, czas jako argument. Logikę dodawaj tu, z testami.
- `js/sync.js`: synchronizacja z `<osoba>/doczytania.json` w prywatnym repozytorium. `parsePerson` musi dawać ten sam folder co w Myo i MaxApki.
- `js/reader.js`: Markdown z PDF-ów i stron → HTML widoku czytania. Treść jest niezaufana: wszystko poza wąskim podzbiorem jest escapowane, obrazki tylko z `<id>.figures/` (jako `<img data-src>`, ładuje je `app.js`); testy w `test/reader.test.js`.
- `js/app.js`: widoki i zdarzenia.
- Półki (`shelves` w dokumencie, `addShelf`/`publicShelf`/`shelfFiles` w `store.js`): zapisany wybór linków. Publiczne publikuje `publishShelves` (`sync.js`) po synchronizacji na gałąź `shelves` publicznego repozytorium (domyślnie gchrupala/doczytania), `<folder>/<slug>.json`, przez Git Data API: za każdym razem jeden commit bez rodziców (`base_tree` z obecnego, więc reszta gałęzi zostaje) i `PATCH` ref z `force`, żeby gałąź nie miała historii; czyta je `polka.html` (`js/polka.js`, HTML w `js/shelf-view.js`). Strony statyczne `polka/<folder>/<slug>/` (index.html i polka.json) buduje `tools/build-site.mjs` w workflow `.github/workflows/pages.yml` (push na main, `repository_dispatch` `doczytania-shelves` wysyłany przez `publishShelves`, ręcznie); wdraża tylko przy Pages ze źródłem GitHub Actions. `sw.js` nie obsługuje ścieżek `polka/`. Zmiana formatu pliku półki (`SHELF_FORMAT`) wymaga zmian w `polka.js`. Na półkę nie trafiają tagi, pliki ani teksty, ani linki z tagiem `PRIVATE_TAG` (`prywatne`); ocena (`rating`) i notatka tylko z `notes`. Ocena: pole `rating` (1–5); stare oceny z Goodreads są na początku notatki („★★★★☆ (4/5)”), więc zawsze `ratingOf`/`noteOf`, a ustawienie oceny przenosi ją z notatki do pola. Starsze wersje aplikacji gubią `rating`. Okładki książek: `meta.cover` (adres https; skrypt w app-data bierze og:image stron książek) i `meta.isbn`.
- Wyszukiwanie książek: Open Library (`bookSearchUrl`, `parseBooks`, `bookOnList`, `addBook` w `store.js`; widok `booksBlock` w `app.js`), tylko po naciśnięciu przycisku, nie przy każdym znaku. Adres pozycji to strona dzieła (`/works/OL…W`), tytuł, okładka i ISBN z najlepiej pasującego wydania. Język wydania: parametr `lang` (ISO 639-1, `BOOK_LANGUAGES`; języki czytelnika w `prefs.bookLangs`, wybrany w `prefs.bookLang`, tylko na urządzeniu). Bez `lang` Open Library bierze język z `Accept-Language`, więc wyszukiwanie „jak wpisano” wysyła `Accept-Language: *`. Dzieło bez wydania w wybranym języku przychodzi w dowolnym innym (rozpoznaje to `parseBooks` po kodzie MARC), więc z językiem idą dwa zapytania i `booksInLanguage` bierze wtedy wydanie „jak wpisano”. `addBook` od razu zapisuje `meta` (`fetchedAt` = chwila dodania, `site: 'Open Library'`, `mobile: true`), więc skrypt w app-data jej nie rusza: pobiera tylko pozycje bez `meta` albo z błędem, a strony bez pola `mobile` sprawdza raz (`unchecked_page`).
- `sw.js`: nowe pliki dopisz do `APP_FILES`; przy każdej zmianie plików aplikacji podbij `VERSION`.
- Opisy stron (`meta`) dopisuje skrypt `.github/scripts/doczytania_metadata.py` w gchrupala/app-data. Nie zmienia `updatedAt`; `meta` łączy się według `meta.fetchedAt`. Zmiana formatu `meta` wymaga zmian po obu stronach.
- PDF-y: plik z aplikacji to `<osoba>/doczytania/<id>.pdf` (pozycja ma `file`, a `url` wskazuje plik w repozytorium), tekst z akcji to `<osoba>/doczytania/<id>.md` (`meta.reflow`). Tekst dostają też strony bez wersji na telefon (`meta.mobile === false`, brak `viewport`). Obrazki tekstu: `<osoba>/doczytania/<id>.figures/<nazwa>-<szer>x<wys>.jpg|png` (rysunki i tabele z PDF-ów wycina paperreader, gchrupala/reader). Plik wysyłany jest przed danymi. Cache `doczytania-files`, `-texts` i `-share` nie są czyszczone przez `sw.js`.

## Git

- Pracuj bezpośrednio na `main`: commituj i wypychaj na `main`.
- Nie twórz innych gałęzi ani pull requestów. To ma pierwszeństwo przed domyślnym ustawieniem sesji, które każe pracować na osobnej gałęzi.

## Zasady

- Interfejs po polsku. Komentarze w kodzie po angielsku.
- Dane w `localStorage` pod `doczytania:v1`; zmiany modelu muszą wczytywać stare dane (`parseDoc`).
- Token GitHuba pod osobnym kluczem `doczytania:sync`; nie może trafić do danych ani kopii.
- Każde usunięcie dopisuje tombstone, inaczej link wróci z innego urządzenia.
- Przed wypchnięciem: `npm test`.
