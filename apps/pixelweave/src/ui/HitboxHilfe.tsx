"use client";
/** Pixel-Studio: Erklärfenster zu Hitboxen und Ankerpunkt — was sie sind, wo sie stecken, wie Spiele (und Scratch) sie nutzen. */
import { Fenster } from "./Dialog";

export function HitboxHilfe({ schliessen }: { schliessen: () => void }) {
  return (
    <Fenster titel="🎯 Hitboxen und Anker – wie geht das?" breite="max-w-2xl" schliessen={schliessen}>
      <div className="text-sm flex flex-col gap-3 max-h-[70vh] overflow-y-auto pr-1">
        <section>
          <h3 className="font-bold">Was ist das?</h3>
          <p>Spiele prüfen Zusammenstöße fast nie Pixel für Pixel, sondern mit einfachen Rechtecken. Die legst du hier je Bild fest:</p>
          <ul className="list-disc pl-5">
            <li><b className="text-green-600">Körper</b> (»Hurtbox«): Hier kann die Figur getroffen werden.</li>
            <li><b className="text-red-600">Treffer</b> (»Hitbox«): Hier macht ein Angriff Schaden, z. B. die Schwertklinge im Schlag-Bild.</li>
            <li><b>✛ Anker</b>: der Punkt, an dem das Spiel die Figur hinstellt und um den es sie dreht – meist zwischen den Füßen. So wackelt eine Figur nicht, wenn die Bilder unterschiedlich breit gezeichnet sind.</li>
          </ul>
        </section>
        <section>
          <h3 className="font-bold">Brauchen sie eine eigene Ebene? Sind sie Farbe im Bild?</h3>
          <p>Nein. Boxen sind keine Pixel, sondern <b>Zahlen</b>, die zum Bild gehören: Art, x, y, Breite, Höhe. Die Leinwand zeigt sie nur als farbige Rahmen (Ansicht → »Hitboxen und Anker zeigen«). In PNG und GIF sind sie nicht enthalten – dein Bild bleibt sauber.</p>
        </section>
        <section>
          <h3 className="font-bold">Wie liest ein Spiel sie, und warum sieht man sie nicht?</h3>
          <p>Exportiere ein <b>Sprite-Sheet</b>: Du bekommst ein PNG mit allen Bildern und ein JSON. Darin steht je Bild z. B.</p>
          <pre className="bg-surface-hover rounded p-2 text-xs overflow-x-auto">{`{ "x": 64, "y": 0, "w": 32, "h": 32, "dauer": 100,
  "boxen": [ { "art": "koerper", "x": 10, "y": 6, "w": 12, "h": 24 },
             { "art": "treffer", "x": 22, "y": 8, "w": 9,  "h": 6 } ],
  "anker": [16, 31] }`}</pre>
          <p>Die Spiel-Engine (Godot, Unity, Phaser, eigenes Spiel …) zeichnet nur das PNG. Die Boxen liest sie aus dem JSON und rechnet damit – gezeichnet werden sie nie, darum sind sie unsichtbar. Getroffen ist, wenn sich zwei Rechtecke überschneiden:</p>
          <pre className="bg-surface-hover rounded p-2 text-xs overflow-x-auto">{`treffer.x < koerper.x + koerper.w  und  koerper.x < treffer.x + treffer.w  und
treffer.y < koerper.y + koerper.h  und  koerper.y < treffer.y + treffer.h`}</pre>
          <p className="text-muted">Dabei rechnet das Spiel die Boxen vorher an die Stelle der Figur in der Welt um (Position minus Anker).</p>
        </section>
        <section>
          <h3 className="font-bold">🐱 In Scratch</h3>
          <p>Scratch kennt keine Boxdaten, aber »wird … berührt?«. Darum: Datei → Exportieren → <b>🐱 Scratch-Figur</b>. Du bekommst</p>
          <ul className="list-disc pl-5">
            <li><b>die Figur</b> – jedes Bild ein Kostüm, der Anker ist der Drehpunkt;</li>
            <li>je Boxart <b>eine Hitbox-Figur</b> (»Name Körper«, »Name Treffer«): gleich viele Kostüme, die Boxen sind ausgefüllt. Ihr Skript setzt den <b>Geist-Effekt auf 100</b> (unsichtbar – »wird berührt?« funktioniert trotzdem, anders als bei »verstecke dich«) und lässt sie der Figur folgen: Ort, Richtung, Größe und Kostümnummer.</li>
          </ul>
          <p>In Scratch: »Figur hochladen«, alle Dateien zusammen auswählen, die Figur nicht umbenennen. Im Gegner fragst du dann z. B.:</p>
          <pre className="bg-surface-hover rounded p-2 text-xs">{`falls <wird [Held Treffer] berührt?> dann
  ändere [Leben] um (-1)`}</pre>
          <p className="text-muted">Zum Prüfen den Geist-Block im Skript der Hitbox-Figur abziehen – dann siehst du die Boxen mitlaufen.</p>
        </section>
        <section>
          <h3 className="font-bold">Tipps</h3>
          <ul className="list-disc pl-5">
            <li>Körperboxen etwas kleiner als die Figur machen – das fühlt sich fairer an.</li>
            <li>»⇢ vom vorigen« übernimmt Boxen und Anker, dann nur anpassen. »⇉ auf alle Bilder« für Figuren, die sich kaum bewegen.</li>
            <li>Treffer-Boxen nur in den Bildern, in denen der Schlag wirklich trifft – nicht beim Ausholen.</li>
            <li>Waffen-Schwünge aus 🎬 Effekte bekommen ihre Treffer-Boxen automatisch.</li>
          </ul>
        </section>
      </div>
    </Fenster>
  );
}
