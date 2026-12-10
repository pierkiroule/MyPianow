import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import App from "./App";
import StudioApp from "./app/StudioApp";
it("renders the voice studio without opening audio, MIDI or microphone", () => {
  const html=renderToStaticMarkup(<App/>);
  for(const label of ["Pianow","Looper piano · audio USB","Reverb","Delay","Glitch","Connecter le piano","WAV"])expect(html).toContain(label);
  expect(html).not.toContain("Déclencheurs intelligents");
  expect(html).not.toContain("Activer la voix");
  expect(html).not.toContain("Fade in");
  expect(html).not.toContain("Réglages FX");
});
it("preserves the legacy studio", () => {
  const html=renderToStaticMarkup(<StudioApp/>);
  for(const label of ["Enregistrer mon piano","Avant la prise","Après la prise","Mes créations","Aucune affiliation"])expect(html).toContain(label);
});
