const $ = (id) => document.getElementById(id);
const clock = () => performance.now() / 1000;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const uuid = () => crypto.randomUUID?.() || String(Date.now() + Math.random());
const storageKey = "pianow-living-1";
const familyKey = "pianow-family-1";
const defaults = {
  name: "Lichen",
  temperament: "patient",
  selected: "branches",
  skins: [
    { id: "branches", name: "Branches", source: "demo", mapping: "top" },
    { id: "danse", name: "Danse", source: "video", mapping: "low" },
    { id: "souffle", name: "Souffle", source: "mic", mapping: "halo" },
  ],
  clips: [],
  meals: [],
  trait: 0,
};
let project, family;
try {
  family = JSON.parse(localStorage.getItem(familyKey));
} catch {}
if (!family?.pianos?.length) {
  let legacy;
  try {
    legacy = JSON.parse(localStorage.getItem(storageKey));
  } catch {}
  family = {
    active: "lichen",
    pianos: [
      {
        ...structuredClone(defaults),
        ...(legacy?.skins?.length ? legacy : {}),
        id: "lichen",
        parent: null,
        meal: null,
      },
    ],
  };
}
project = family.pianos.find((p) => p.id === family.active) || family.pianos[0];
for (const p of family.pianos) {
  for (const builtin of defaults.skins) {
    if (!p.skins.some((s) => s.id === builtin.id)) p.skins.push({ ...builtin });
  }
}
const isBorn = () =>
  Boolean(
    project.born ||
    project.clips.length ||
    project.name !== defaults.name ||
    family.pianos.length > 1 ||
    project.skins.length > defaults.skins.length,
  );
let birthStep = 0;
const draft = { soul: project.temperament, skin: project.selected };
const status = (s) => {
  if ($("status").textContent !== s) $("status").textContent = s;
  if ($("settings").open) {
    $("settings-status").hidden = false;
    $("settings-status").textContent = s;
  }
  if ($("config").open) {
    $("config-status").hidden = false;
    $("config-status").textContent = s;
  }
};
const skin = () =>
  project.skins.find((s) => s.id === project.selected) || project.skins[0];
function save() {
  try {
    localStorage.setItem(familyKey, JSON.stringify(family));
    return true;
  } catch {
    status(
      "Stockage plein : les nouveaux changements ne resteront pas après fermeture.",
    );
    return false;
  }
}
const temperNames = {
  patient: "Patiente",
  curieux: "Curieuse",
  discret: "Discrète",
};
const mappings = {
  top: "Reprend la note haute",
  low: "Reprend la note basse",
  echo: "Reprend la note à l’octave haute",
  halo: "Ouvre un halo d’écho",
};
let wetBus = null,
  wetSource = null,
  wetStream = null,
  micStream = null,
  micSource = null,
  micAnalyser = null,
  micTimer = null;
function profile() {
  return {
    skin: { ...skin() },
    temperament: project.temperament,
    trait: project.trait,
  };
}
const soulChoices = [
  ["patient", "Patiente", "Attend un vrai élan avant de te répondre."],
  ["curieux", "Curieuse", "Réagit aux petits mouvements du milieu."],
  [
    "discret",
    "Discrète",
    "Laisse passer les petits gestes. Répond aux plus francs.",
  ],
];
const skinTips = {
  demo: "Réagit à un souffle simulé. Rien à brancher.",
  video: "Réagit au mouvement d’une vidéo muette.",
  mic: "Réagit aux impulsions d’un micro, sans l’enregistrer.",
};
function renderBirth(focus = false) {
  const nameStep = birthStep === 2;
  $("step-number").textContent = "Naissance · " + (birthStep + 1) + " / 3";
  $("birth-title").textContent = [
    "Choisis son âme",
    "Choisis sa peau",
    "Donne-lui un nom",
  ][birthStep];
  $("birth-hint").textContent = [
    "À quel point ton piano se laisse-t-il surprendre ?",
    "Qu’est-ce qui pourra le faire réagir ?",
    "Tu pourras changer ces choix après.",
  ][birthStep];
  $("birth-form").hidden = !nameStep;
  $("birth-choices").hidden = nameStep;
  $("birth-back").hidden = birthStep === 0;
  $("birth-next").textContent = nameStep
    ? "Faire naître mon piano"
    : "Continuer";
  const list =
    birthStep === 0
      ? soulChoices
      : project.skins.map((x) => [x.id, x.name, skinTips[x.source]]);
  const key = birthStep === 0 ? "soul" : "skin";
  $("birth-choices").replaceChildren(
    ...(nameStep
      ? []
      : list.map(([id, label, hint]) => {
          const button = document.createElement("button"),
            name = document.createElement("strong"),
            copy = document.createElement("small");
          button.type = "button";
          button.className = "birth-choice";
          name.textContent = label;
          copy.textContent = hint;
          button.setAttribute("aria-pressed", String(draft[key] === id));
          button.append(name, copy);
          button.onclick = () => {
            draft[key] = id;
            for (const entry of $("birth-choices").children)
              entry.setAttribute("aria-pressed", String(entry === button));
          };
          return button;
        })),
  );
  if (focus) $("birth-title").focus();
}
function updateSourceButton() {
  const name = skin().source;
  $("source-needed").hidden = !(
    (name === "video" && (!videoEl || videoEl.paused)) ||
    (name === "mic" && !micStream)
  );
}
function render() {
  const born = isBorn();
  $("birth").hidden = born;
  $("stage").hidden = !born;
  $("open-config").hidden = !born;
  if (!born) renderBirth();
  $("name").textContent = project.name;
  $("rename").value = project.name;
  $("temper").value = project.temperament;
  $("stage-soul").textContent = temperNames[project.temperament];
  $("stage-skin").textContent = skin().name;
  updateSourceButton();
  $("source-needed").textContent =
    skin().source === "video" ? "Ajouter une vidéo muette" : "Activer le micro";
  $("lineage").replaceChildren(
    ...family.pianos.map((p) => new Option(p.name, p.id)),
  );
  $("lineage").value = project.id;
  $("lineage").disabled = working;
  $("child").disabled = working;
  $("skin").replaceChildren(
    ...project.skins.map((x) => new Option(x.name, x.id)),
  );
  $("skin").value = skin().id;
  const total = project.clips.length,
    audible = project.clips.some((c) => !c.muted);
  $("count").hidden = !total;
  $("count").textContent = total + (total === 1 ? " piste" : " pistes");
  $("score-empty").hidden = Boolean(total);
  $("mix-actions").hidden = !total;
  $("all-muted").hidden = !total || audible;
  $("video-control").hidden = skin().source !== "video";
  $("demo-source").hidden = skin().source !== "demo";
  $("mic").hidden = skin().source !== "mic";
  $("feed").textContent = "Donner ce morceau à " + project.name;
  $("feed").disabled =
    !lastExport || project.meals.includes(lastExport.key) || working;
  $("export-done").hidden = $("feed").disabled;
  $("memory").textContent = project.meals.length
    ? project.meals.length +
      (project.meals.length === 1
        ? " morceau transmis. "
        : " morceaux transmis. ") +
      (project.trait > 0
        ? "Les réponses aiguës sont devenues plus familières."
        : project.trait < 0
          ? "Les réponses graves sont devenues plus familières."
          : "Pas de préférence de registre nette.")
    : "Aucun morceau transmis. L’âme n’a pas encore évolué.";
  $("listen").disabled = !audible || working;
  $("listen").textContent = transport ? "Arrêter" : "Écouter";
  $("export").disabled = !audible || working;
  updateKeep();
  const openRows = new Set(
    [...$("clips").querySelectorAll("details[open]")].map(
      (row) => row.dataset.id,
    ),
  );
  const scale = Math.max(0.5, timelineEnd());
  const scroll = $("clips").scrollTop;
  $("clips").replaceChildren(
    ...project.clips.map((clip, i) => {
      const li = document.createElement("li"),
        head = document.createElement("header"),
        title = document.createElement("strong"),
        time = document.createElement("span"),
        bar = document.createElement("div"),
        ink = document.createElement("i");
      li.className = clip.muted ? "track track-muted" : "track";
      li.dataset.id = clip.id;
      title.className = "track-title";
      title.textContent = "Piste " + (i + 1);
      time.className = "track-start";
      time.textContent =
        clip.at.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) +
        " s · " +
        clip.profile.skin.name;
      head.append(title, time);
      bar.className = "track-bar";
      bar.setAttribute("aria-hidden", "true");
      bar.style.gridColumn = "1/-1";
      ink.style.left = (100 * clip.at) / scale + "%";
      ink.style.width = Math.max(2, (100 * clip.duration) / scale) + "%";
      bar.append(ink);
      function control(label, heading, change, disabled = false) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-label", heading + " " + (i + 1));
        button.disabled = working || Boolean(transport) || disabled;
        button.onclick = () => {
          change();
          save();
          render();
          const next = [...$("clips").children].find(
            (x) => x.dataset.id === clip.id,
          );
          (
            next?.querySelector("button") ||
            (!$("undo-remove").hidden ? $("undo-remove") : $("keep"))
          ).focus({ preventScroll: true });
        };
        return button;
      }
      const mute = control(
        clip.muted ? "Réactiver" : "Couper",
        clip.muted ? "Réactiver la piste" : "Couper la piste",
        () => {
          clip.muted = !clip.muted;
        },
      );
      mute.className = "track-mute";
      mute.setAttribute("aria-pressed", String(Boolean(clip.muted)));
      const more = document.createElement("details"),
        summary = document.createElement("summary"),
        tools = document.createElement("div");
      more.className = "track-more";
      more.dataset.id = clip.id;
      more.name = "pistes";
      more.open = openRows.has(clip.id);
      summary.textContent = "Options de la piste";
      tools.className = "track-tools";
      const before = project.clips[i - 1];
      tools.append(
        control(
          "Au début",
          "Placer au début la piste",
          () => {
            clip.at = 0;
          },
          !clip.at,
        ),
        control(
          "Après la précédente",
          "Placer après la précédente la piste",
          () => {
            clip.at = Math.min(300, before.at + before.duration);
          },
          !before,
        ),
        control(
          "−1 s",
          "Avancer d’une seconde la piste",
          () => {
            clip.at = Math.max(0, clip.at - 1);
          },
          !clip.at,
        ),
        control("+1 s", "Reculer d’une seconde la piste", () => {
          clip.at = Math.min(300, clip.at + 1);
        }),
        control(
          "Dupliquer",
          "Dupliquer la piste",
          () =>
            project.clips.splice(i + 1, 0, {
              ...structuredClone(clip),
              id: uuid(),
              at: Math.min(300, clip.at + clip.duration),
            }),
          total >= 32,
        ),
        control("Changer la réponse", "Changer la réponse de la piste", () => {
          const p = profile();
          clip.profile = {
            ...p,
            skin: { ...p.skin, source: clip.profile.skin.source },
          };
          clip.impulses = reconstruct(clip);
          clip.answers = rebuild(clip);
        }),
        control("Retirer", "Retirer la piste", () => {
          const removed = project.clips.splice(i, 1)[0];
          lastRemoved = { piano: project.id, index: i, clip: removed };
          status("Piste retirée. Tu peux annuler.");
        }),
      );
      more.append(summary, tools);
      li.append(head, mute, bar, more);
      return li;
    }),
  );
  $("clips").scrollTop = scroll;
  $("undo-remove").hidden = lastRemoved?.piano !== project.id;
}

let ac,
  output,
  midiAccess,
  transport = null,
  lastExport = project.meal,
  lastRemoved = null,
  working = false;
const activeVoices = new Map(),
  rendered = new Set();
function audio() {
  if (!ac) {
    ac = new AudioContext({ latencyHint: "interactive" });
    output = ac.createGain();
    output.gain.value = 0.5;
    output.connect(ac.destination);
    wetBus = wetPath(ac, ac.destination);
    output.connect(wetBus.input);
  }
  if (ac.state === "suspended") ac.resume().catch(() => {});
  return ac;
}
function wetPath(ctx, destination) {
  const input = ctx.createGain(),
    delay = ctx.createDelay(0.8),
    wet = ctx.createGain(),
    filter = ctx.createBiquadFilter(),
    feedback = ctx.createGain();
  delay.delayTime.value = 0.28;
  filter.type = "lowpass";
  filter.frequency.value = 2800;
  feedback.gain.value = 0.36;
  wet.gain.value = 0;
  input.connect(delay);
  delay.connect(filter);
  filter.connect(wet).connect(destination);
  filter.connect(feedback).connect(delay);
  return { input, gain: wet.gain };
}
function activateHalo(bus, from, m) {
  if (!bus) return;
  const g = bus.gain;
  g.setValueAtTime(0, from);
  g.linearRampToValueAtTime(0.32 * m, from + 0.06);
  g.linearRampToValueAtTime(0, from + Math.min(0.6, 0.5 + 0.1 * m));
}
function sound(ctx, bus, n, v, at, end = null) {
  const env = ctx.createGain(),
    a = ctx.createOscillator(),
    b = ctx.createOscillator(),
    mix = ctx.createGain();
  const f = 440 * 2 ** ((n - 69) / 12);
  a.frequency.value = f;
  b.frequency.value = f * 2.002;
  mix.gain.value = 0.17;
  b.connect(mix).connect(env);
  a.connect(env);
  env.connect(bus);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(Math.max(0.001, v * 0.17), at + 0.013);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 3.1);
  a.start(at);
  b.start(at);
  let release = Infinity;
  function stop(t) {
    const x = Math.max(at + 0.021, t);
    if (x >= release) return;
    release = x;
    if (t < at) {
      env.gain.cancelScheduledValues(at);
      env.gain.setValueAtTime(0.0001, at);
    } else if (env.gain.cancelAndHoldAtTime) env.gain.cancelAndHoldAtTime(x);
    else {
      env.gain.cancelScheduledValues(x);
      env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), x);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, x + 0.18);
    a.stop(x + 0.2);
    b.stop(x + 0.2);
  }
  if (end !== null) stop(end);
  else {
    a.stop(at + 3.4);
    b.stop(at + 3.4);
  }
  return stop;
}
const keyLabels = ["Do", "Ré", "Mi", "Fa", "Sol", "La", "Si", "Do"];
const pitches = [60, 62, 64, 65, 67, 69, 71, 72],
  codes = ["a", "s", "d", "f", "g", "h", "j", "k"];
const held = new Map(),
  harmony = new Map(),
  pedalChannels = new Set();
let notes = [],
  controls = [],
  impulses = [],
  signal = [],
  answers = [],
  lastMotion = 0,
  lastResponse = -99,
  lastTouch = -99,
  origin = clock(),
  captureStart = null,
  capturePlacement = null,
  capturedProfile = null,
  lastSignal = "demo",
  videoEl = null,
  videoURL = null,
  frame = null,
  frameTime = -1;
const nowRel = () => clock() - origin;
function ensureCapture() {
  if (captureStart === null) {
    captureStart = nowRel();
    capturePlacement = transport
      ? Math.max(0, clock() - transport.start)
      : null;
    capturedProfile = profile();
  }
}
function startNote(n, v, port = "demo", ch = 0) {
  const key = port + ":" + ch + ":" + n;
  if (held.has(key)) endNote(n, port, ch);
  ensureCapture();
  const t = nowRel(),
    entry = { t, end: null, n, v, ch, port };
  held.set(key, entry);
  harmony.set(n, v);
  notes.push(entry);
  lastTouch = t;
  if (port === "demo") {
    const ctx = audio();
    activeVoices.set(key, sound(ctx, output, n, v, ctx.currentTime));
  }
  updateKeys();
}
function endNote(n, port = "demo", ch = 0) {
  const key = port + ":" + ch + ":" + n,
    entry = held.get(key);
  if (!entry) return;
  entry.end = nowRel();
  lastTouch = entry.end;
  held.delete(key);
  const stop = activeVoices.get(key);
  if (stop) {
    stop(ac.currentTime);
    activeVoices.delete(key);
  }
  updateKeys();
}
function pedal(ch, value) {
  ensureCapture();
  if (value >= 64) pedalChannels.add(ch);
  else pedalChannels.delete(ch);
  controls.push({ t: nowRel(), ch, cc: 64, value });
}
function updateKeep() {
  $("keep").disabled = working || !notes.length;
}
function updateKeys() {
  updateKeep();
  for (const b of $("keys").children)
    b.setAttribute(
      "aria-pressed",
      String(held.has("demo:0:" + b.dataset.note)),
    );
}
for (let i = 0; i < pitches.length; i++) {
  const n = pitches[i],
    b = document.createElement("button");
  b.dataset.note = n;
  b.textContent = keyLabels[i];
  b.title = codes[i].toUpperCase();
  b.setAttribute("aria-pressed", "false");
  b.addEventListener("pointerdown", (e) => {
    b.setPointerCapture(e.pointerId);
    if (!working) startNote(n, 0.75);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    b.addEventListener(type, () => endNote(n));
  b.addEventListener("click", (e) => {
    if (e.detail === 0 && !working) {
      startNote(n, 0.75);
      setTimeout(() => endNote(n), 230);
    }
  });
  $("keys").append(b);
}
addEventListener("keydown", (e) => {
  const i = codes.indexOf(e.key.toLowerCase());
  if (
    i < 0 ||
    e.repeat ||
    working ||
    !isBorn() ||
    $("settings").open ||
    $("config").open ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)
  )
    return;
  e.preventDefault();
  startNote(pitches[i], 0.75);
});
addEventListener("keyup", (e) => {
  const i = codes.indexOf(e.key.toLowerCase());
  if (i >= 0) endNote(pitches[i]);
});
addEventListener("blur", () => {
  for (const t of [...held.values()])
    if (t.port === "demo") endNote(t.n, t.port, t.ch);
});
function syncMidi() {
  for (const [id, ports] of [
    ["midiIn", midiAccess.inputs],
    ["midiOut", midiAccess.outputs],
  ]) {
    const element = $(id),
      prior = element.value;
    element.replaceChildren(
      new Option("Aucune", ""),
      ...[...ports.values()].map((p) => new Option(p.name || p.id, p.id)),
    );
    if (ports.has(prior)) element.value = prior;
  }
  for (const p of midiAccess.inputs.values()) p.onmidimessage = null;
  const input = midiAccess.inputs.get($("midiIn").value);
  if (input)
    input.onmidimessage = (e) => {
      if (working || performance.now() < ignoreIncomingUntil) return;
      const [s, n, v] = e.data,
        ch = s & 15,
        type = s & 240;
      if (type === 144 && v > 0) startNote(n, v / 127, "midi", ch);
      if (type === 128 || (type === 144 && v === 0)) endNote(n, "midi", ch);
      if (type === 176 && [64, 66, 67].includes(n)) {
        if (n === 64) pedal(ch, v);
        else {
          ensureCapture();
          controls.push({ t: nowRel(), ch, cc: n, value: v });
        }
      }
    };
}
let ignoreIncomingUntil = 0;
$("midi").onclick = async () => {
  try {
    if (!navigator.requestMIDIAccess)
      throw Error(
        "MIDI indisponible ici. Essaie Chrome ou Edge sur ordinateur.",
      );
    midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    $("midi-ports").hidden = false;
    midiAccess.onstatechange = syncMidi;
    syncMidi();
    status("MIDI autorisé. Choisis l’entrée et la sortie Yamaha.");
  } catch (e) {
    status(e.message || "Autorisation MIDI refusée.");
  }
};
$("midiIn").onchange = () => {
  for (const t of [...held.values()])
    if (t.port === "midi") endNote(t.n, t.port, t.ch);
  syncMidi();
};
const midiPort = () => midiAccess?.outputs.get($("midiOut").value);
function phraseReply(t, intensity, p, refs) {
  if (!refs.length || p.skin.mapping === "halo") return null;
  const x = refs.slice().sort((a, b) => a - b);
  const root =
    p.skin.mapping === "low"
      ? x[0]
      : p.skin.mapping === "echo"
        ? clamp(x.at(-1) + 12, 0, 127)
        : p.trait < -0.1
          ? x[0]
          : x.at(-1);
  return {
    t,
    end: t + 0.22 + intensity * 0.36,
    n: root,
    v: 0.21 + intensity * 0.26,
    ch: 0,
  };
}
const cutoff = (p) =>
  p.temperament === "curieux"
    ? 0.28
    : p.temperament === "discret"
      ? 0.57
      : 0.42;
function reconstruct(clip) {
  if (!clip.signal?.length) return clip.impulses;
  const hits = [];
  let last = 0,
    lastResponse = -99,
    previous = null;
  for (const f of clip.signal) {
    const threshold = cutoff(clip.profile);
    if (
      previous === f.kind &&
      f.gate &&
      f.m >= threshold &&
      last < threshold &&
      f.t - lastResponse > 0.65 &&
      f.refs.length
    ) {
      hits.push({ t: f.t, intensity: f.m, refs: f.refs });
      lastResponse = f.t;
    }
    previous = f.kind;
    last = f.m;
  }
  return hits;
}
function rebuild(clip) {
  return clip.impulses
    .map((q) => phraseReply(q.t, q.intensity, clip.profile, q.refs))
    .filter(Boolean);
}
const ownMidiNotes = new Set();
function instant(a) {
  const out = midiPort();
  if (out) {
    try {
      const start = performance.now();
      out.send([0x90, a.n, Math.round(a.v * 127)], start);
      ownMidiNotes.add(a.n);
      out.send([0x80, a.n, 0], start + (a.end - a.t) * 1000);
      setTimeout(() => ownMidiNotes.delete(a.n), (a.end - a.t) * 1000 + 25);
    } catch {
      status("Sortie MIDI perdue.");
    }
  } else if (ac && ac.state === "running")
    sound(ac, output, a.n, a.v, ac.currentTime, ac.currentTime + a.end - a.t);
}
function input(kind, m) {
  if (skin().source !== kind) return;
  document.documentElement.style.setProperty(
    "--motion",
    String(clamp(m, 0, 1)),
  );
  if (working || captureStart === null || !notes.length) {
    lastMotion = m;
    return;
  }
  const t = nowRel(),
    p = capturedProfile,
    threshold = cutoff(p);
  const refs = pedalChannels.size
    ? [...harmony.keys()]
    : [
        ...new Set(
          notes
            .filter((x) => x.t >= lastTouch - 0.8 || x.end === null)
            .map((x) => x.n),
        ),
      ];
  const gate = Boolean(
    t - lastTouch > 0.23 &&
    (pedalChannels.size || t - lastTouch < 5) &&
    !held.size,
  );
  if (t - captureStart < 30)
    signal.push({
      t,
      m: Math.round(m * 1000) / 1000,
      kind,
      gate,
      refs: gate ? refs.slice().sort((a, b) => a - b) : [],
    });
  if (
    kind === lastSignal &&
    m >= threshold &&
    lastMotion < threshold &&
    t - lastResponse > 0.65 &&
    gate &&
    t - captureStart < 30 &&
    refs.length
  ) {
    const q = { t, intensity: m, refs: refs.slice().sort((a, b) => a - b) };
    const a = phraseReply(t, m, p, refs);
    impulses.push(q);
    if (a) {
      answers.push(a);
      instant(a);
    } else if (ac?.state === "running" && (!midiPort() || wetStream))
      activateHalo(wetBus, ac.currentTime, m);
    lastResponse = t;
  }
  lastSignal = kind;
  lastMotion = m;
}
setInterval(() => {
  const t = clock(),
    m = clamp(
      0.24 +
        0.27 * Math.sin(t * 1.52) +
        0.19 * Math.sin(t * 3.13) +
        0.18 * Math.sin(t * 0.51),
      0,
      1,
    );
  input("demo", m);
}, 80);
const canvas = document.createElement("canvas");
canvas.width = 32;
canvas.height = 20;
const frameContext = canvas.getContext("2d", { willReadFrequently: true });
setInterval(() => {
  if (
    !videoEl ||
    videoEl.paused ||
    videoEl.readyState < 2 ||
    videoEl.currentTime === frameTime
  )
    return;
  if (videoEl.currentTime < frameTime) {
    frame = null;
    lastMotion = 0;
  }
  frameTime = videoEl.currentTime;
  try {
    frameContext.drawImage(videoEl, 0, 0, 32, 20);
    const data = frameContext.getImageData(0, 0, 32, 20).data;
    let delta = 0;
    if (frame) {
      for (let i = 0; i < data.length; i += 4)
        delta +=
          Math.abs(data[i] - frame[i]) +
          Math.abs(data[i + 1] - frame[i + 1]) +
          Math.abs(data[i + 2] - frame[i + 2]);
      input("video", clamp(delta / (32 * 20 * 3 * 27), 0, 1));
    }
    frame = data;
  } catch {
    frame = null;
  }
}, 105);
$("video").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  stopMic();
  if (videoEl) {
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.load();
  }
  if (videoURL) URL.revokeObjectURL(videoURL);
  videoURL = URL.createObjectURL(file);
  videoEl = document.createElement("video");
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.loop = true;
  videoEl.src = videoURL;
  frame = null;
  frameTime = -1;
  if (skin().source !== "video") {
    project.selected =
      project.skins.find((s) => s.source === "video")?.id || project.selected;
    save();
    render();
  }
  try {
    await videoEl.play();
    updateSourceButton();
    status(
      "La vidéo est muette. " + project.name + " répond à ses mouvements.",
    );
  } catch {
    updateSourceButton();
    status("Cette vidéo n’est pas lisible. Essaie une vidéo MP4.");
  }
};
setInterval(() => {
  if (captureStart === null) return;
  const t = nowRel();
  if (t - captureStart > 31) {
    const decision = t - 29;
    notes = notes.filter((x) => x.end === null || x.end >= decision);
    controls = controls.filter((x) => x.t >= decision);
    answers = answers.filter((x) => x.t >= decision);
    impulses = impulses.filter((x) => x.t >= decision);
    signal = signal.filter((x) => x.t >= decision);
    if (notes.length) captureStart = Math.max(decision, notes[0].t);
    else if (!held.size) captureStart = null;
    updateKeep();
  }
}, 500);
function timelineEnd() {
  return project.clips.reduce((end, c) => Math.max(end, c.at + c.duration), 0);
}
function resetCapture() {
  for (const t of held.values()) t.segmented = true;
  notes = [...held.values()];
  controls = [];
  impulses = [];
  signal = [];
  answers = [];
  if (held.size) {
    for (const e of held.values()) e.t = nowRel();
    captureStart = nowRel();
    capturePlacement = transport
      ? Math.max(0, clock() - transport.start)
      : null;
    capturedProfile = profile();
  } else {
    captureStart = null;
    capturePlacement = null;
    harmony.clear();
    lastResponse = -99;
  }
}
$("keep").onclick = () => {
  if (!notes.length) {
    status("Joue quelques notes avant de garder un passage.");
    return;
  }
  if (project.clips.length >= 32) {
    status("32 passages conservés. Retire-en un avant de continuer.");
    return;
  }
  const end = nowRel(),
    start = Math.max(captureStart, end - 30),
    clean = notes
      .filter((n) => (n.end ?? end) > start)
      .map(({ t, end: off, n, v, ch }) => ({
        t: Math.max(0, t - start),
        end: Math.max(0.02, (off ?? end) - start),
        n,
        v,
        ch,
      }));
  if (!clean.length) {
    status("Le geste est trop court. Essaie une phrase.");
    return;
  }
  const offset = clamp(
    capturePlacement === null
      ? 0
      : capturePlacement + Math.max(0, start - captureStart),
    0,
    300,
  );
  const shift = (list) =>
    list
      .filter((n) => n.t >= start)
      .map((n) => ({
        ...n,
        t: n.t - start,
        ...("end" in n ? { end: n.end - start } : {}),
      }));
  const c = {
    id: uuid(),
    at: offset,
    duration: Math.max(0.3, end - start),
    notes: clean,
    controls: shift(controls),
    impulses: shift(impulses),
    signal: shift(signal),
    answers: shift(answers),
    profile: capturedProfile || profile(),
  };
  project.clips.push(c);
  resetCapture();
  if (save())
    status(
      project.clips.length === 1
        ? "Piste gardée. Écoute-la ou joue une autre phrase."
        : offset > 0
          ? "Piste gardée au moment où tu as commencé à jouer."
          : "Nouvelle piste superposée. Joue encore ou écoute le résultat.",
    );
  render();
  $("clips").scrollTop = $("clips").scrollHeight;
};
function arrangement() {
  const notes = [],
    cc = [],
    replies = [],
    fx = [];
  let duration = 0.5;
  for (const c of project.clips) {
    if (c.muted) continue;
    duration = Math.max(duration, c.at + c.duration);
    for (const n of c.notes)
      notes.push({ ...n, t: n.t + c.at, end: n.end + c.at });
    for (const n of c.answers)
      replies.push({ ...n, t: n.t + c.at, end: n.end + c.at });
    for (const m of c.controls) cc.push({ ...m, t: m.t + c.at });
    if (c.profile.skin.mapping === "halo")
      for (const q of c.impulses)
        fx.push({ t: q.t + c.at, intensity: q.intensity });
  }
  return {
    notes,
    replies,
    cc,
    fx: fx.sort((a, b) => a.t - b.t),
    duration: Math.max(
      duration,
      ...notes.map((n) => n.end),
      ...replies.map((n) => n.end),
      0.5,
    ),
  };
}
function packets(score) {
  const rows = new Map(),
    events = [];
  for (const p of score.cc)
    events.push({
      t: p.t,
      bytes: [0xb0 + (p.ch & 15), p.cc, p.value],
      order: 1,
    });
  for (const p of [...score.notes, ...score.replies]) {
    const key = (p.ch & 15) + ":" + p.n;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(p);
  }
  for (const group of rows.values()) {
    group.sort((a, b) => a.t - b.t);
    for (let i = 0; i < group.length; i++) {
      const p = group[i],
        ch = p.ch & 15,
        end = Math.min(p.end, group[i + 1]?.t ?? Infinity);
      if (end <= p.t) continue;
      events.push(
        {
          t: p.t,
          bytes: [0x90 + ch, p.n, clamp(Math.round(p.v * 127), 1, 127)],
          order: 2,
        },
        { t: end, bytes: [0x80 + ch, p.n, 0], order: 0 },
      );
    }
  }
  return events.sort((a, b) => a.t - b.t || a.order - b.order);
}
function schedule(out, score, startMs) {
  for (const p of packets(score)) out.send(p.bytes, startMs + p.t * 1000);
  for (const ch of new Set(score.cc.map((p) => p.ch & 15)))
    for (const c of [64, 66, 67])
      out.send([0xb0 + ch, c, 0], startMs + (score.duration + 0.055) * 1000);
}
function stopTransport() {
  if (!transport) return;
  clearTimeout(transport.timer);
  if (transport.out) {
    try {
      transport.out.clear?.();
      for (const n of transport.used) transport.out.send([0x80 + n.ch, n.n, 0]);
      for (const ch of transport.pedals)
        for (const cc of [64, 66, 67]) transport.out.send([0xb0 + ch, cc, 0]);
    } catch {}
  }
  for (const off of rendered) off(ac?.currentTime || 0);
  if (wetBus) {
    wetBus.gain.cancelScheduledValues(ac.currentTime);
    wetBus.gain.setValueAtTime(0, ac.currentTime);
  }
  rendered.clear();
  transport = null;
  render();
}
$("listen").onclick = () => {
  if (transport) {
    stopTransport();
    status("Le passage repose.");
    return;
  }
  const score = arrangement(),
    out = midiPort(),
    delay = 0.09;
  try {
    if (out) schedule(out, score, performance.now() + delay * 1000);
    else {
      const ctx = audio(),
        base = ctx.currentTime + delay;
      for (const n of [...score.notes, ...score.replies])
        rendered.add(sound(ctx, output, n.n, n.v, base + n.t, base + n.end));
    }
    if (score.fx.length && (!out || wetStream)) {
      const ctx = audio();
      for (const f of score.fx)
        activateHalo(wetBus, ctx.currentTime + delay + f.t, f.intensity);
    }
    transport = {
      out,
      start: clock() + delay,
      used: [...score.notes, ...score.replies],
      pedals: new Set(score.cc.map((x) => x.ch)),
      timer: setTimeout(
        () => {
          rendered.clear();
          transport = null;
          render();
          status("La place est libre. Joue si tu veux répondre.");
        },
        (score.duration + 0.55) * 1000,
      ),
    };
    render();
    status(
      out
        ? "Le Yamaha rejoue. Tes mains peuvent lui répondre."
        : "Écoute de la composition avec le piano de démonstration.",
    );
  } catch (e) {
    status("Lecture impossible : " + e.message);
  }
};
function filename() {
  return project.name.trim().replace(/[\\/:*?"<>|]+/g, "-") || "PiaNow";
}
function download(blob, name) {
  const a = document.createElement("a"),
    u = URL.createObjectURL(blob);
  a.href = u;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
function wav(buffer) {
  const ch = Math.min(2, buffer.numberOfChannels),
    rate = buffer.sampleRate,
    n = buffer.length,
    bytes = new ArrayBuffer(44 + n * ch * 2),
    view = new DataView(bytes);
  const str = (i, s) => {
    for (let x = 0; x < s.length; x++) view.setUint8(i + x, s.charCodeAt(x));
  };
  str(0, "RIFF");
  view.setUint32(4, bytes.byteLength - 8, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * ch * 2, true);
  view.setUint16(32, ch * 2, true);
  view.setUint16(34, 16, true);
  str(36, "data");
  view.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, i) => buffer.getChannelData(i));
  for (let i = 0, o = 44; i < n; i++)
    for (let c = 0; c < ch; c++, o += 2)
      view.setInt16(o, Math.round(clamp(data[c][i], -1, 1) * 32767), true);
  return new Blob([bytes], { type: "audio/wav" });
}
function usbConstraints(id) {
  return {
    deviceId: { exact: id },
    channelCount: { ideal: 2 },
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  };
}
function stopWet() {
  wetSource?.disconnect();
  wetStream?.getTracks().forEach((t) => t.stop());
  wetSource = null;
  wetStream = null;
  $("monitor").textContent = "Activer le halo USB en direct";
}
$("monitor").onclick = async () => {
  if (wetStream) {
    stopWet();
    return;
  }
  const id = $("audioIn").value;
  if (!id) {
    status("Choisis d’abord l’entrée USB Yamaha (pas le micro du PC).");
    return;
  }
  if (
    !/yamaha|clavinova|usb|digital piano/i.test(
      $("audioIn").selectedOptions[0].textContent,
    )
  ) {
    status(
      "Pour éviter un larsen, le halo n’accepte qu’une entrée identifiée comme USB ou Yamaha.",
    );
    return;
  }
  try {
    const ctx = audio();
    wetStream = await navigator.mediaDevices.getUserMedia({
      audio: usbConstraints(id),
    });
    wetSource = ctx.createMediaStreamSource(wetStream);
    wetSource.connect(wetBus.input);
    $("monitor").textContent = "Couper le halo USB";
    status(
      "Halo actif sur la sortie audio de l’ordinateur. Le piano direct ne traverse pas PiaNow.",
    );
  } catch (e) {
    stopWet();
    status(e.message);
  }
};
function stopMic() {
  clearInterval(micTimer);
  micSource?.disconnect();
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = null;
  $("mic").textContent = "Écouter le micro";
  updateSourceButton();
}
$("mic").onclick = async () => {
  if (micStream) {
    stopMic();
    return;
  }
  if (skin().source !== "mic") {
    status("Crée ou choisis une peau à l’écoute du micro.");
    return;
  }
  try {
    const ctx = audio();
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        autoGainControl: false,
        noiseSuppression: false,
        echoCancellation: false,
      },
    });
    micSource = ctx.createMediaStreamSource(micStream);
    micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 1024;
    micSource.connect(micAnalyser);
    const samples = new Float32Array(1024);
    micTimer = setInterval(() => {
      micAnalyser.getFloatTimeDomainData(samples);
      let energy = 0;
      for (const x of samples) energy += x * x;
      input("mic", clamp(Math.sqrt(energy / samples.length) * 20, 0, 1));
    }, 80);
    $("mic").textContent = "Couper le micro";
    render();
    status(
      "Le micro ne s’entend pas. Seules ses impulsions peuvent faire répondre le piano.",
    );
  } catch (e) {
    stopMic();
    status("Micro indisponible : " + e.message);
  }
};
async function pianoDevices() {
  const devices = await navigator.mediaDevices.enumerateDevices(),
    prior = $("audioIn").value;
  $("audioIn").replaceChildren(
    new Option("Choisir l’entrée USB", ""),
    ...devices
      .filter(
        (x) =>
          x.kind === "audioinput" &&
          x.deviceId &&
          x.deviceId !== "default" &&
          x.deviceId !== "communications",
      )
      .map((x, i) => new Option(x.label || "Entrée " + (i + 1), x.deviceId)),
  );
  if ([...$("audioIn").options].some((o) => o.value === prior))
    $("audioIn").value = prior;
}
$("audioInputs").onclick = async () => {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    await pianoDevices();
    $("audio-ports").hidden = false;
    status(
      "Choisis explicitement l’entrée USB Yamaha. Aucune prise n’est en cours.",
    );
  } catch (e) {
    status("Accès aux entrées audio impossible : " + e.message);
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
};
async function yamahaRender(score) {
  const out = midiPort(),
    id = $("audioIn").value;
  if (!out || !id)
    throw Error("Relie une sortie MIDI et sélectionne l’entrée USB du Yamaha.");
  const ctx = audio();
  if (!ctx.audioWorklet)
    throw Error(
      "Cette capture PCM demande un navigateur compatible AudioWorklet.",
    );
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: usbConstraints(id),
  });
  let node, source, silent, timer;
  const frames = [];
  try {
    await ctx.audioWorklet.addModule("./capture.js");
    source = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, "pianow-pcm", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
    });
    silent = ctx.createGain();
    silent.gain.value = 0;
    source.connect(node).connect(silent).connect(ctx.destination);
    await new Promise((ok, fail) => {
      const limit = setTimeout(
        () => fail(Error("Aucun flux PCM reçu de cette entrée USB.")),
        3500,
      );
      node.port.onmessage = (e) => {
        if (e.data.channels?.length) {
          frames.push(e.data.channels);
          clearTimeout(limit);
          ok();
        }
      };
    });
    const start = performance.now() + 120;
    const offset =
      frames.reduce((s, f) => s + f[0].length, 0) / ctx.sampleRate + 0.12;
    schedule(out, score, start);
    status(
      "Le Yamaha rejoue ta composition. Laisse la page ouverte jusqu’à la fin.",
    );
    await new Promise((resolve) => {
      timer = setTimeout(resolve, (score.duration + 1.65) * 1000);
    });
    if (!stream.active || ctx.state !== "running")
      throw Error("La capture USB a été interrompue.");
    if (frames.length < 2) throw Error("Capture USB incomplète.");
    const peak = frames.reduce((max, f) => {
      for (const samples of f)
        for (let i = 0; i < samples.length; i += 4)
          max = Math.max(max, Math.abs(samples[i]));
      return max;
    }, 0);
    if (peak < 0.0005)
      throw Error(
        "Le retour USB est silencieux. Vérifie le port MIDI, l’entrée et le volume du Yamaha.",
      );
    const ch = frames[0].length,
      n = frames.reduce((sum, f) => sum + f[0].length, 0),
      b = new AudioBuffer({
        length: n,
        numberOfChannels: ch,
        sampleRate: ctx.sampleRate,
      });
    let at = 0;
    for (const f of frames) {
      for (let i = 0; i < ch; i++) b.getChannelData(i).set(f[i] || f[0], at);
      at += f[0].length;
    }
    return score.fx.length ? await haloOverCapture(b, score, offset) : b;
  } finally {
    clearTimeout(timer);
    stream.getTracks().forEach((t) => t.stop());
    node?.disconnect();
    source?.disconnect();
    silent?.disconnect();
    try {
      out.clear?.();
      for (const p of [...score.notes, ...score.replies])
        out.send([0x80 + (p.ch & 15), p.n, 0]);
      for (const ch of new Set(score.cc.map((p) => p.ch & 15)))
        for (const cc of [64, 66, 67]) out.send([0xb0 + ch, cc, 0]);
    } catch {}
  }
}
async function haloOverCapture(buffer, score, offset) {
  const ctx = new OfflineAudioContext(
      buffer.numberOfChannels,
      buffer.length,
      buffer.sampleRate,
    ),
    src = ctx.createBufferSource(),
    wet = wetPath(ctx, ctx.destination);
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.connect(wet.input);
  for (const f of score.fx) activateHalo(wet, f.t + offset, f.intensity);
  src.start();
  return ctx.startRendering();
}
async function demoRender(score) {
  const ctx = new OfflineAudioContext(
      1,
      Math.ceil((score.duration + 1) * 44100),
      44100,
    ),
    bus = ctx.createGain(),
    wet = wetPath(ctx, ctx.destination);
  bus.connect(ctx.destination);
  bus.connect(wet.input);
  for (const n of [...score.notes, ...score.replies])
    sound(ctx, bus, n.n, n.v, n.t, n.end);
  for (const f of score.fx) activateHalo(wet, f.t, f.intensity);
  return ctx.startRendering();
}
function fingerprint(score) {
  const s = JSON.stringify(score);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36) + ":" + s.length;
}
$("export").onclick = async () => {
  if (working) return;
  stopTransport();
  stopWet();
  working = true;
  render();
  const score = arrangement(),
    mode = $("renderMode").value;
  try {
    status("Le morceau prend sa forme finale…");
    const buffer =
      mode === "yamaha" ? await yamahaRender(score) : await demoRender(score);
    download(
      wav(buffer),
      filename() + (mode === "demo" ? "-demo" : "") + ".wav",
    );
    const total = project.clips
      .filter((c) => !c.muted)
      .flatMap((c) =>
        c.impulses.map((q, i) => ({
          n: c.answers[i]?.n,
          mid: (q.refs[0] + q.refs.at(-1)) / 2,
        })),
      );
    lastExport = {
      key: fingerprint(score),
      high: total.filter((x) => x.n > x.mid).length,
      low: total.filter((x) => x.n < x.mid).length,
    };
    project.meal = lastExport;
    save();
    status(
      "WAV prêt. Si ce morceau compte, tu peux le transmettre à " +
        project.name +
        ".",
    );
  } catch (e) {
    status("Export interrompu : " + e.message);
  } finally {
    working = false;
    render();
  }
};
$("feed").onclick = () => {
  if (!lastExport || project.meals.includes(lastExport.key)) return;
  const delta = lastExport.high - lastExport.low;
  project.trait = clamp(project.trait + Math.sign(delta) * 0.16, -1, 1);
  project.meals.push(lastExport.key);
  save();
  render();
  status(
    delta
      ? project.name +
          " retient une couleur de ce morceau. Les anciennes prises ne changent pas."
      : project.name +
          " garde le souvenir du morceau, sans changer de tempérament.",
  );
};
function changePiano(p) {
  if (working || held.size || notes.length) {
    render();
    status(
      "Garde ton passage ou laisse-le s’effacer avant de changer de piano.",
    );
    return;
  }
  stopTransport();
  stopMic();
  stopWet();
  resetCapture();
  project = p;
  family.active = p.id;
  lastExport = p.meal;
  save();
  render();
  status(p.name + " est à l’écoute.");
}
$("lineage").onchange = () => {
  const p = family.pianos.find((p) => p.id === $("lineage").value);
  if (p) changePiano(p);
};
$("child").onclick = () => {
  if (working || held.size || notes.length) {
    status("Garde d’abord le passage en cours.");
    return;
  }
  if (family.pianos.length >= 8) {
    status("Cette lignée compte déjà huit pianos.");
    return;
  }
  const p = {
    ...structuredClone(defaults),
    id: uuid(),
    parent: project.id,
    name: project.name.slice(0, 20) + " II",
    temperament: project.temperament,
    trait: project.trait,
    skins: structuredClone(project.skins),
    selected: project.selected,
    meal: null,
  };
  family.pianos.push(p);
  changePiano(p);
  status(p.name + " est né. Il hérite d’un caractère, pas de tes morceaux.");
  $("rename").focus();
};
$("rename").onchange = () => {
  project.name = $("rename").value.trim().slice(0, 24) || "Lichen";
  save();
  render();
};
$("temper").onchange = () => {
  project.temperament = $("temper").value;
  save();
  render();
};
$("skin").onchange = () => {
  if (captureStart !== null && !held.size) {
    resetCapture();
    status("Nouvelle peau. Le prochain passage part d’une page blanche.");
  } else if (held.size) {
    $("skin").value = project.selected;
    status("Relâche les touches pour changer de peau.");
    return;
  }
  project.selected = $("skin").value;
  lastMotion = 0;
  if (skin().source !== "mic") stopMic();
  save();
  render();
};
$("newSkin").onclick = () => {
  $("skinBuilder").hidden = !$("skinBuilder").hidden;
  $("newSkin").setAttribute("aria-expanded", String(!$("skinBuilder").hidden));
  if (!$("skinBuilder").hidden) $("skinName").focus();
};
$("saveSkin").onclick = () => {
  const name = $("skinName").value.trim();
  if (!name) {
    $("skinName").focus();
    return;
  }
  if (held.size) {
    status("Relâche les touches avant de changer de peau.");
    return;
  }
  if (project.skins.length >= 24) {
    status("24 peaux sont déjà installées.");
    return;
  }
  const p = {
    id: uuid(),
    name,
    source: $("source").value,
    mapping: $("mapping").value,
  };
  resetCapture();
  project.skins.push(p);
  project.selected = p.id;
  $("skinBuilder").hidden = true;
  $("newSkin").setAttribute("aria-expanded", "false");
  $("skinName").value = "";
  save();
  render();
  status(
    p.source === "video"
      ? "La peau est née. Donne-lui une vidéo à sentir."
      : p.source === "mic"
        ? "La peau est née. Active le micro quand tu veux."
        : "La peau est née. Elle écoute un souffle simulé.",
  );
};
addEventListener("pagehide", () => {
  stopTransport();
  const out = midiPort();
  if (out) {
    try {
      for (const n of ownMidiNotes) out.send([0x80, n, 0]);
    } catch {}
  }
  stopMic();
  stopWet();
  if (videoURL) URL.revokeObjectURL(videoURL);
});

function openPiano(section) {
  $("settings-status").textContent = "";
  $("settings-status").hidden = true;
  $("skin-section").open = section === "skin";
  $("soul-section").open = section === "soul";
  $("settings").showModal();
}
$("open-settings").onclick = () => openPiano();
$("open-soul").onclick = () => openPiano("soul");
$("open-skin").onclick = () => openPiano("skin");
$("source-needed").onclick = () => openPiano("skin");
$("open-config").onclick = () => {
  $("config-status").textContent = "";
  $("config-status").hidden = true;
  $("config").showModal();
};
$("undo-remove").onclick = () => {
  if (lastRemoved?.piano !== project.id || project.clips.length >= 32) return;
  project.clips.splice(lastRemoved.index, 0, lastRemoved.clip);
  lastRemoved = null;
  save();
  render();
  status("Piste restaurée.");
};
function birthNext() {
  if (birthStep < 2) {
    birthStep++;
    renderBirth(true);
    return;
  }
  project.name = $("birth-name").value.trim().slice(0, 24) || "Lichen";
  project.temperament = draft.soul;
  project.selected = draft.skin;
  project.born = true;
  render();
  if (save()) status("Joue quelques notes, puis laisse un silence.");
  $("name").focus({ preventScroll: true });
}
$("birth-next").onclick = birthNext;
$("birth-back").onclick = () => {
  birthStep = Math.max(0, birthStep - 1);
  renderBirth(true);
};
$("birth-form").onsubmit = (e) => {
  e.preventDefault();
  birthNext();
};
render();
