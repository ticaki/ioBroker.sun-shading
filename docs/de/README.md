![Logo](../../admin/sun-shading.png)
# ioBroker.sun-shading – Anleitung auf Deutsch

[English version](../../README.md)

Dieser Adapter fährt einen Rollladen genau dann in den Sonnenschutz, wenn die Sonne durch sein Fenster auf eine Stelle
scheint, die dir wichtig ist: das Sofa, den Schreibtisch, den Bildschirm, ein Stück Boden.

Dafür nimmt er das Haus aus dem 3D-Grundriss des Adapters [3D Home](https://github.com/psychoschurik/ioBroker.home3d)
(home3d) und verfolgt die Sonnenstrahlen hindurch. Schatten werfen: Außen- und Innenwände mit der Tiefe ihrer
Fensterlaibungen, Böden und Decken, das Dach mit seinen Überständen, Dachfenster, Giebelfenster, die der Dachschräge
folgen, und Balkone. Türen zwischen Räumen gelten als offen, solange du es nicht anders einstellst; Glastüren lassen
die Sonne immer durch, Durchgänge ohne Tür sind immer offen. Mehr dazu unter
[Türen und Durchgänge](#türen-und-durchgänge).

Ohne home3d geht es auch: Dann zeichnest du in den Einstellungen einen einfachen eigenen Plan – Wände, Fenster darin
und Platten (Decke, Vordach, Balkon) mit ihren Höhen.

## So funktioniert es

1. In den Einstellungen das Projekt und den Plan von home3d wählen – oder einen einfachen eigenen Plan zeichnen.
2. **Zonen** in den Plan zeichnen: Quader mit Grundfläche, Unter- und Oberkante. Es gehen beliebig viele Zonen, und
   eine Zone kann für alle Fenster gelten oder nur für einige.
3. Jedem Fenster seinen Rollladen geben: den State, in den die Position geschrieben wird. Für Fenster, die in home3d
   schon einen Rollladen haben, lassen sich die States mit einem Klick übernehmen. Ein Fenster ohne solchen State ist
   auch in Ordnung: Dann zeigt der Adapter nur in seinen eigenen States, was er tun würde – für ein eigenes Skript
   oder ein Fenster ohne Motor.
4. Ab dann schaut der Adapter in einem festen Takt nach der Sonne. Jede Zone wird mit Punkten belegt; von jedem Punkt,
   der zur Sonne zeigt, wird ein Strahl bis zur Sonne verfolgt. Liegt genug von einer Zone durch ein Fenster in der
   Sonne, fährt der Rollladen dieses Fensters in seine Sonnenschutz-Position. Ist die Sonne weg, fährt er dorthin
   zurück, wo er vorher stand.

Die Einstellungen zeigen das Haus in 3D mit den Zonen, der Sonne von jetzt oder von einem beliebigen Tag und einer
beliebigen Uhrzeit und den Strahlen, die eine Zone erreichen. So siehst du, was der Adapter sieht. Trage über dem Plan
Tag und Uhrzeit ein, um dorthin zu springen; „Jetzt“ führt zurück. Es gilt die Zeit des ioBroker-Servers; läuft der in UTC, die deines Browsers. **Licht hervorheben** zeichnet das Haus blass und
grau: Dann ist am besten zu erkennen, wohin die Sonne fällt.

![Beispiel: direktes Sonnenlicht und Sonnenlicht über einen Spiegel](../../img/example-mirror.png)

*Das Wohnzimmer von oben an einem Winternachmittag. Gelb: wo die Sonne in den Raum fällt. Die kleine Zone links liegt
in der direkten Sonne (gelbe Strahlen). Die Zone rechts bekommt keine direkte Sonne, aber der Spiegel wirft sie
dorthin (türkise Strahlen und der helle türkise Fleck an Boden und Wand). Die Pfeile außen zeigen, wo die Sonne
einfällt; orange markiert die Fenster, die Sonnenschutz verlangen.*

## Was entscheidet, ob ein Rollladen fährt

- **Die Geometrie.** Nur Fenster, durch die die Sonne wirklich auf eine Zone fällt.
- **Sensoren (optional).** Beliebig viele States mit einer Zahl: Helligkeit (Lux), UV-Index, Strahlung, Temperatur,
  Wind … von einem eigenen Sensor oder aus einem Wetter-Adapter. Meist entscheidet ein State für das ganze Haus; ein
  Sensor kann aber auch nur für einzelne Fenster gelten. Jeder Sensor hat zwei Grenzen: Er stimmt ab der ersten zu
  und so lange, bis der Wert die zweite unterschritten hat. Ist die erste Grenze kleiner als die zweite, zählt er
  andersherum (ein Wert, der niedrig bleiben muss, zum Beispiel Wind). Alle normalen Sensoren müssen zustimmen.
- **Lichtsensoren (optional).** Bei Lichtsensoren reichen zwei Grenzen nicht, deshalb hat jeder Sensor eine Art:
  - *Normaler Sensor (muss zustimmen):* Der Wert zählt so, wie er ist, etwa bei Temperatur oder Wind.
  - *Lichtsensor außen (Lichteinfall mitberechnet):* Tiefe Abendsonne und der Schatten des Hauses werden mitberechnet.
    Trage seine Höhe ein und zieh seinen Punkt im Plan dorthin, wo er hängt. Hell zählt immer. Dunkel zählt nur,
    solange er laut Plan in der Sonne liegt; im Schatten oder bei sehr tiefer Sonne gilt bis zum Sonnenuntergang, was
    er zuletzt gesehen hat. Ziehen abends Wolken auf, bleibt das deshalb womöglich unbemerkt.
  - *Lichtsensor innen (löst nur aus):* Ist er hell, scheint die Sonne. Ist er dunkel, zählt er nicht, denn der
    Rollladen davor kann zu sein.

  Bei Sensoren in Lux werden passende Grenzen eingetragen. Von mehreren Lichtsensoren genügt einer, der die Sonne sieht,
  und es gilt, was zuletzt gemeldet wurde; morgens muss erst einer von ihnen Sonne sehen. Normale Sensoren müssen
  zusätzlich zustimmen.
- **Bestätigte Werte.** Von den States der Sensoren und Rollläden zählen nur bestätigte Werte (`ack`); ein
  unbestätigter ist ein Befehl, den noch niemand ausgeführt hat. States in `0_userdata.0` zählen immer, dort müssen
  Skripte also nichts bestätigen.
- **Takt.** Alle 60 Sekunden wird neu verfolgt, wohin die Sonne fällt; das lässt sich in den Einstellungen ändern.
  Sensoren und Wartezeiten werden im selben Takt geprüft, spätestens aber alle 60 Sekunden. Gezählt wird ab dem Start
  des Adapters.
- **Sonnenhöhe.** Unter einer Mindesthöhe wird nicht beschattet, morgens wie abends. Gemeint ist die Höhe, die im State
  `sun.elevation` steht.
  - *0* heißt: solange die Sonne überhaupt zu sehen ist, bei freiem Blick auf einen ebenen Horizont. Der Adapter geht dann
    bis −0,6°, denn die Luft biegt das Licht der Sonne, und man sieht sie noch, wenn sie rechnerisch schon unter dem
    Horizont steht.
  - *Jeder andere Wert* gilt genau so, wie er dasteht: Bei 3 endet das Beschatten, wenn die Sonne tiefer als 3° steht.
    Das ist sinnvoll, wenn Hügel, Bäume oder Häuser die tiefe Sonne verdecken: Schau auf `sun.elevation`, wenn die Sonne
    bei dir verschwindet, und trage diesen Wert ein.
- **Wartezeiten.** Die Sonne muss einige Minuten auf einer Zone liegen, bevor der Rollladen fährt, und einige Minuten
  weg sein, bevor er zurückfährt. So bewegt eine vorbeiziehende Wolke ihn nicht zweimal.
- **Du.** Ein Rollladen, der schon weiter unten steht, wird in Ruhe gelassen. Fährt jemand einen Rollladen von Hand,
  während er beschattet, lässt der Adapter die Finger davon, bis die Sonne weg war. Der State `enabled` schaltet alles
  ab.

Der Adapter bewegt einen Rollladen nur in zwei Momenten: wenn der Sonnenschutz beginnt und wenn er endet. Alles
andere bleibt deine Sache oder die einer Rollladensteuerung, etwa das Öffnen am Morgen und das Schließen am Abend.
Daraus folgt: Ist ein Rollladen noch geschlossen, wenn der Sonnenschutz beginnt, und wird er danach geöffnet, fährt
der Adapter ihn nicht nachträglich in den Sonnenschutz. Das geschieht erst, wenn die Sonne weg war und wiederkommt.
Wer morgens automatisch öffnet, lässt die Automatik deshalb am besten nur bis zur Position des Sonnenschutzes
öffnen, solange `windows.<fenster>.shading` gesetzt ist.

Welche States anderer Adapter der Adapter verwendet, zeigt Admin im Objekte-Tab (ab Admin 8.3.28 mit
js-controller 8): Bei den States der Rollläden und der Sensoren steht dort unter „Verwendung“ das Fenster oder der
Sensor, und Admin warnt, bevor du einen solchen State löschst. Das gilt auch, wenn die Instanz gestoppt ist.

## Zusammen mit einer Rollladensteuerung (shuttercontrol)

Du brauchst diesen Adapter nicht, um deine Rollläden zu fahren. Wenn du schon
[shuttercontrol](https://github.com/simatec/ioBroker.shuttercontrol) benutzt, behalte es: Es macht weiter alles, was
es bisher macht (Zeiten, Verzögerungen, Fensterkontakte, Urlaub, Handbedienung). Dieser Adapter sagt ihm nur, **wann
die Sonne wirklich durch ein Fenster auf eine deiner Zonen scheint**.

**Die Idee in einem Satz:** Für jedes Fenster hat dieser Adapter einen State mit einer Zahl, und shuttercontrol schaut
auf diese Zahl statt auf ein Thermometer.

| State dieses Adapters | Was er sagt |
| --- | --- |
| `sun-shading.0.windows.<fenster>.demand` | `100` = jetzt beschatten, `0` = nicht. Die Sensoren, die du in diesem Adapter eingerichtet hast, sind schon berücksichtigt. **Nimm diesen, wenn du unsicher bist.** |
| `sun-shading.0.windows.<fenster>.share` | Wie viel Prozent einer Zone durch dieses Fenster in der Sonne liegen (0 … 100). Für alle, die die Grenze lieber selbst in shuttercontrol festlegen. |

### Schritt für Schritt

1. In diesem Adapter: Plan wählen, Zonen zeichnen. Im Reiter für die Rollläden den State des Rollladens bei jedem
   Fenster **leer lassen**, das shuttercontrol fährt. Sonst würden zwei Adapter denselben Rollladen bewegen.
2. Speichern und in die Objekte schauen: Unter `sun-shading.0.windows` gibt es jetzt für jedes Fenster einen Ordner.
   Kopiere die ID seines States `demand`.
3. In shuttercontrol den Rollladen öffnen, der vor diesem Fenster hängt, und zu seinen Sonnenschutz-Einstellungen
   gehen:

   | Feld in shuttercontrol | Was du einträgst |
   | --- | --- |
   | Art der Sonnenschutzsteuerung | **Außentemperatur/Lichtsensor** (die Variante *ohne* „Himmelsrichtung“) |
   | Objekt-ID der Außentemperatur | die ID aus Schritt 2, z. B. `sun-shading.0.windows.wohnzimmer_fenster.demand` |
   | Sollwert Außentemperatur | `50` |
   | Hysterese Außentemperatur | `10` |
   | Objekt-ID des Sonnenschutz-Lichtsensors | leer, oder dein Helligkeitssensor, wenn er mitentscheiden soll |
   | Rollladenhöhe beim Runterfahren | wie weit der Rollladen für den Sonnenschutz schließen soll |

4. Schritt 3 für jeden Rollladen wiederholen, jeweils mit dem State **seines** Fensters.

### Warum geht das, obwohl das Feld „Temperatur“ heißt?

shuttercontrol ist egal, was die Zahl bedeutet. Es beschattet, sobald die Zahl beim Sollwert oder darüber liegt, und
hört auf, wenn sie darunter gefallen ist. `demand` ist 100 oder 0, der Sollwert ist 50: Bei 100 beschattet
shuttercontrol, bei 0 hört es auf. Nichts davon muss eine Temperatur sein.

### Was du dort nicht mehr brauchst

Die Himmelsrichtung des Fensters und den „+/- Bereich der Sonnenposition“. Das ist die grobe Schätzung („die Sonne
steht irgendwo im Süden“), die dieser Adapter durch das Verfolgen der Strahlen ersetzt.

### Gut zu wissen

- Dieser Adapter schreibt nichts in shuttercontrol hinein. shuttercontrol liest nur den State; du kannst jeden der
  beiden abschalten, ohne den anderen kaputt zu machen.
- Das Feld für die Außentemperatur ist durch diesen State belegt. shuttercontrol kann für diesen Rollladen also nicht
  zusätzlich auf ein echtes Thermometer schauen. Soll die Temperatur mitzählen, trage das Thermometer als Sensor in
  diesem Adapter ein: `demand` zeigt dann nur 100, solange es warm genug ist.
- `demand` wechselt sofort. Die Verzögerungen vor und nach dem Beschatten sind die, die du in shuttercontrol
  einstellst.
- Mit `share` statt `demand` ist der Sollwert der Prozentwert, ab dem du beschatten willst: `1` = sobald irgendetwas
  von einer Zone Sonne bekommt, `20` = ab einem Fünftel der Zone. `share` weiß nichts von deinen Sensoren.
- Die Anleitung folgt der Dokumentation von shuttercontrol 3.0; in anderen Versionen können die Felder anders heißen.

## Türen und Durchgänge

Was eine Tür tut, hängt davon ab, wie sie in home3d gezeichnet ist (Aussehen der Tür) und in welcher Wand sie sitzt:

| Tür in home3d | In einer Außenwand | Zwischen zwei Räumen |
| --- | --- | --- |
| Glastür | lässt die Sonne herein, zählt als Fenster | lässt die Sonne immer durch |
| Schiebetür | lässt die Sonne herein, zählt als Fenster | wie eine Tür ohne Glas |
| Haustür mit Glas, mit einem oder zwei Seitenteilen | die Sonne kommt nur durch das Glas, zählt als Fenster | durch das Glas; ganz offen, wenn Türen als offen gelten |
| Tür ohne Glas | geschlossen, keine Sonne | offen oder zu, je nach „Türen gelten als offen“ |
| Durchgang ohne Tür | lässt die Sonne herein, ist aber kein Fenster | immer offen |

Eine Tür, die als Fenster zählt, steht in der Liste der Rollläden und hat eigene States wie jedes Fenster. Durch einen
Durchgang liegt die Sonne auf einer Zone und wird angezeigt, die Zone verlangt aber keinen Rollladen: Es gibt dort
keinen, der sie abhalten könnte.

## Spiegel

Der Adapter verfolgt die Sonne auch über Spiegel: Wirft ein Spiegel die Sonne auf eine Zone, verlangt die Zone den
Rollladen des Fensters, durch das die Sonne kam.

- Möbel aus home3d, die nach Art oder Name ein Spiegel sind („mirror“, „Spiegel“), stehen in den Einstellungen in
  einer Liste; hake die an, die verfolgt werden sollen. Sie gelten als senkrecht, die Vorderseite ist die, die home3d
  als Vorderseite zeigt.
- Eigene Spiegel setzt du als flaches Rechteck in den Plan: Ort, Breite und Höhe, Unterkante, Drehung und Neigung.

## Hindernisse

Wo etwas der Sonne im Weg steht, das der Plan nicht kennt – ein Schrank, eine Trennwand, eine große Pflanze, ein Baum
vor dem Haus –, setzt du mit dem Werkzeug „Hindernis“ einen Quader in den Plan: Rechteck aufziehen, dann Unter- und
Oberkante über dem Boden einstellen. Die Sonne endet an einem Hindernis wie an einer Wand, auch die Sonne, die ein
Spiegel weiterwirft. Die 3D-Ansicht zeigt es, und das Licht der Fenster endet darauf.

- Ein Hindernis ist ein massiver Quader. Einen Tisch zeichnest du besser nur als seine Platte (Unterkante 0,7 m,
  Oberkante 0,75 m) als einen Quader bis zum Boden.
- Eine Zone in einem Hindernis liegt im Schatten. Eine Zone, die darauf liegt oder genau so groß ist wie das
  Hindernis, nicht.
- Ein Hindernis lässt sich abschalten, ohne es zu löschen.

## States

| State | Bedeutung |
| --- | --- |
| `enabled` | Sonnenschutz eingeschaltet (schreibbar) |
| `sun.azimuth`, `sun.elevation` | Wo die Sonne steht |
| `zones.<zone>.sunlit` | Die Sonne liegt durch ein Fenster, das für die Zone zählt, auf der Zone |
| `zones.<zone>.share` | Anteil der sonnenzugewandten Flächen der Zone, der in der Sonne liegt |
| `zones.<zone>.windows` | Die Fenster, deren Rollläden diese Zone verlangt |
| `windows.<fenster>.sunlit` | Die Sonne erreicht durch dieses Fenster eine Zone |
| `windows.<fenster>.share` | Größter Anteil einer Zone, der durch dieses Fenster in der Sonne liegt, in Prozent: die reine Geometrie, ohne Wartezeiten und Sensoren |
| `windows.<fenster>.demand` | 100, solange die Sonne durch dieses Fenster eine Zone erreicht und die Sensoren zustimmen, sonst 0; ohne die Wartezeiten |
| `windows.<fenster>.shading` | Der Rollladen dieses Fensters ist im Sonnenschutz – oder wäre es |
| `windows.<fenster>.position` | Die Position, die der Adapter für den Rollladen dieses Fensters will |

Die States eines Fensters gibt es für jedes Fenster des Plans, mit oder ohne Rollladen dahinter. `shading` und
`position` folgen den Wartezeiten und den Sensoren; ein Skript kann sich einfach daran hängen.

Löschst du eine Zone oder schaltest ein Fenster ab, werden dessen States gelöscht. Was du aufzeichnest (History, SQL,
InfluxDB), bleibt stehen und meldet, dass nichts beschattet wird; brauchst du es nicht mehr, lösche es selbst.

## Was der Adapter nicht weiß

- Nachbarhäuser, Bäume und das Gelände: Sie stehen nicht im Plan von home3d. Was zählt, kannst du als Hindernis
  einsetzen, im eigenen Plan auch als Platte einzeichnen.
- Treppenlöcher: Eine Etage ist über die ganze Fläche ihrer Räume geschlossen.
- Möbel aus home3d werfen keinen Schatten; sie werden nur gezeichnet. Der Plan sagt nur, wie groß ein Möbel ist, nicht
  welche Form es hat. Setze ein Hindernis, wo ein Möbel die Sonne von einer Zone abhält.
- Ob eine Tür gerade offen steht: Eine Außentür gilt immer als geschlossen, eine Tür zwischen zwei Räumen so, wie du
  es eingestellt hast.
- Ein Spiegel wirft die Sonne einmal weiter: Licht von einem Spiegel zum nächsten wird nicht verfolgt.
- Ob ein Rollladen schon unten ist, ändert die Rechnung nicht: Der Adapter fragt, wohin die Sonne fallen würde.
