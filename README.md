# Habits40

Estetyczny, spokojny dziennik codziennych nawyków stworzony z myślą o kobietach 40+.

## Funkcje
- **Każdy dzień to nowa kartka** — pole do swobodnego wpisania, co dzisiaj zrobiłaś, z automatycznym zapisem.
- **Dodatkowe, opcjonalne elementy dnia** — jedna dobra rzecz dnia (wdzięczność), nastrój oraz własne nawyki do odhaczenia.
- **Powrót do każdego dnia w czasie**:
  - **Widok Dnia** — nawigacja dzień po dniu oraz szybki wybór dowolnej daty.
  - **Widok Miesiąca** — pełny kalendarz z podglądem wpisów.
  - **Widok Roku** — przegląd wszystkich 12 miesięcy i aktywności w roku.
  - **Archiwum lat** — hierarchiczny podział **Lata → Miesiące → Dni** z wyszukiwarką i filtrami.
- **Prywatność i kopia zapasowa** — lokalny zapis w przeglądarce (`localStorage`) z eksportem i importem pliku JSON.

## Uruchomienie lokalne
Wystarczy otworzyć plik `index.html` bezpośrednio w przeglądarce lub uruchomić prosty serwer lokalny:

```bash
python3 -m http.server 8080
```

i przejść pod adres `http://localhost:8080`.

## Plany rozwoju (Firebase)
Warstwa zapisu danych (`StorageAdapter` w `app.js`) została wydzielona tak, aby w kolejnym etapie łatwo podpiąć zapis w chmurze **Firebase Firestore** oraz logowanie użytkownika.

