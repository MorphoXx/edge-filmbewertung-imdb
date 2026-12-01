# Filmbewertung am Mauszeiger für Microsoft Edge

Die Erweiterung erkennt Filmtitel in den Links einer Webseite, etwa in einer Themenliste auf myGully. Wer mit dem Mauszeiger kurz auf einem Filmlink bleibt, sieht zuerst „Suchen …“ und anschließend die IMDb-Bewertung mit Titel und Erscheinungsjahr. Ein Klick auf das Sternsymbol schaltet die Funktion für den aktuellen Tab ein oder aus.

Aus `Dune.Part.Two.2024.German.DL.1080p.BluRay` erkennt sie **Dune Part Two (2024)**. Enthält der Link bereits eine IMDb-Titel-ID, verwendet die Erweiterung diese direkt. Bei mehrdeutigen Treffern zeigt sie die Titel mit ihren Erscheinungsjahren an.

## Installation in Edge

1. Den gewünschten Versionsstand als ZIP herunterladen und entpacken.
2. In Edge `edge://extensions` öffnen und den **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** wählen und den Unterordner `Filmbewertung` mit der `manifest.json` auswählen.
4. Eine Webseite öffnen, das Sternsymbol anklicken und auf einen Filmlink zeigen.

Für ein Update die Dateien im bisher geladenen Erweiterungsordner ersetzen. Anschließend unter `edge://extensions` die Erweiterung neu laden und die Webseite aktualisieren.

## Datenquellen

Die Titelsuche übermittelt den bereinigten Filmtitel an Wikidata. Die IMDb-Bewertungsdatei wird beim ersten eindeutigen Treffer geladen und lokal gespeichert. Nach 24 Stunden wird beim nächsten Abruf eine Aktualisierung versucht. Die Erweiterung benötigt keinen API-Schlüssel. Die IMDb-Daten sind für die persönliche, nichtkommerzielle Nutzung vorgesehen.

Information courtesy of IMDb (https://www.imdb.com). Used with permission.

[Wikidata](https://www.wikidata.org/) · [IMDb-Datensätze](https://developer.imdb.com/non-commercial-datasets/)

## Versionen

**v1.0.1** · Die Bewertung erscheint mit 32 Pixeln Abstand oberhalb des Mauszeigers. An den Fensterrändern weicht sie diagonal aus und hält Platz für die Linkadresse frei.

**v1.0.0** · Erste Fassung mit Titelerkennung, IMDb-Bewertung und Anzeige neben dem Mauszeiger.
