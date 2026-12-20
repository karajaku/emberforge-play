"use strict";
// Offline procedural Foley: short noise transients plus inharmonic metal resonances.
const GameSound = (() => {
  let context, master, noise;
  const voices = new Set();
  function unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!context) {
        context = new Audio();
        master = context.createGain();
        master.gain.value = 0.6;
        master.connect(context.destination);
        noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.3), context.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      if (context.state === "suspended") context.resume().catch(() => {});
    } catch {}
  }
  function stop() {
    for (const voice of voices) { try { voice.stop(); } catch {} }
    voices.clear();
  }
  function voice(source, at, duration, volume, filter, attack = 0.003) {
    const gain = context.createGain();
    // A fractional-sample onset can precede its first automation event by one
    // sample. Start muted so a delayed texture cannot click at unity gain.
    gain.gain.value = 0.0001;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    if (filter) { source.connect(filter); filter.connect(gain); }
    else source.connect(gain);
    gain.connect(master);
    voices.add(source);
    source.onended = () => { voices.delete(source); source.disconnect(); filter?.disconnect(); gain.disconnect(); };
    source.start(at);
    source.stop(at + duration + 0.01);
  }
  function tone(hz, at, duration, volume = 0.08, type = "sine") {
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    voice(osc, at, duration, volume);
  }
  function hit(at, pitch = 1, volume = 1) {
    const source = context.createBufferSource(), filter = context.createBiquadFilter();
    source.buffer = noise;
    filter.type = "highpass";
    filter.frequency.value = 1600;
    voice(source, at, 0.065, 0.24 * volume, filter);
    tone(145 * pitch, at, 0.09, 0.22 * volume, "triangle");
    for (const [hz, amp, tail] of [[830, .13, .34], [1427, .085, .44], [2351, .05, .25], [3917, .022, .16]])
      tone(hz * pitch, at, tail, amp * volume);
  }
  function coins(at, count) {
    for (let i = 0; i < count; i++) {
      const time = at + i * 0.047 + (i % 3) * 0.012;
      const hz = [2180, 2760, 3290, 2470, 3650][i % 5];
      tone(hz, time, 0.15, 0.075);
      tone(hz * 1.47, time, 0.09, 0.025);
    }
  }
  // Offsets, pitch, decay and gain for a single pickup. Higher grades add a
  // second gesture without raising the peak of the combat mix.
  const gearAccents = {
    magic:  [[0,1245,.15,.037],[.006,2317,.11,.017],[.042,1860,.12,.015]],
    rare:   [[0,740,.15,.032],[.008,1531,.14,.018],[.072,1109,.18,.029],[.076,2303,.13,.013]],
    unique: [[0,659,.18,.031],[.004,1379,.12,.018],[.072,988,.13,.027],[.152,1319,.24,.032],[.157,2731,.16,.015]]
  };
  const emberAccents = {
    rare:   [[0,392,.20,.043],[.006,794,.10,.012],[.050,587,.19,.033],[.104,784,.22,.040]],
    exotic: [[0,330,.21,.047],[.055,495,.19,.034],[.108,660,.20,.041],[.173,990,.23,.041],[.180,1320,.18,.022]]
  };
  function accent(notes, at, wave) {
    for (const [offset,hz,decay,gain] of notes) tone(hz,at+offset,decay,gain,wave);
  }
  // First comes the physical contact. A band of noise gives cloth and flame
  // a different attack from the short, inharmonic partials of metal.
  // Each voice is [onset, frequency, decay, gain, waveform or noise filter].
  const contacts = {
    sword:   [[0,2900,.085,.052,"highpass"],[.012,1035,.18,.043,"sine"],[.016,2435,.091,.027,"sine"]],
    dagger:  [[0,3630,.036,.041,"highpass"],[0,1730,.090,.043,"sine"],[.043,2460,.072,.035,"triangle"]],
    axe:     [[0,650,.068,.090,"bandpass"],[0,370,.115,.047,"triangle"],[.019,1243,.15,.035,"sine"]],
    mace:    [[0,240,.080,.058,"triangle"],[.004,890,.088,.100,"lowpass"],[.038,555,.086,.039,"triangle"]],
    plate:   [[0,1150,.056,.105,"bandpass"],[.006,473,.118,.048,"triangle"],[.052,765,.090,.043,"bandpass"]],
    cloth:   [[0,1370,.094,.117,"bandpass"],[.063,2570,.11,.075,"bandpass"],[.085,520,.047,.027,"triangle"]],
    jewel:   [[0,2135,.122,.046,"sine"],[.046,2830,.132,.037,"sine"],[.071,1680,.175,.025,"sine"]],
    ember:   [[0,1790,.150,.075,"bandpass"],[.014,436,.158,.050,"triangle"],[.068,3300,.046,.039,"highpass"]],
    stone:   [[0,690,.050,.105,"bandpass"],[.003,645,.047,.051,"triangle"],[.043,881,.035,.028,"triangle"]],
    fiber:   [[0,1280,.103,.136,"bandpass"],[.049,2380,.081,.110,"bandpass"]],
    crystal: [[0,1820,.146,.044,"sine"],[.015,3090,.105,.024,"sine"],[.065,2300,.072,.025,"triangle"]],
    seal:    [[0,650,.054,.075,"bandpass"],[.007,938,.11,.047,"triangle"],[.046,1495,.073,.023,"sine"]],
    charm:   [[0,1290,.11,.061,"bandpass"],[.017,1050,.134,.040,"sine"],[.075,1575,.124,.024,"sine"]],
    coin:    [[0,2180,.082,.044,"sine"],[.031,2980,.062,.027,"sine"]]
  };
  const slotVoice = {helm:"plate",armor:"plate",shoulder:"plate",legs:"plate",gloves:"cloth",cloak:"cloth",neck:"jewel",ring:"jewel"};
  const resourceVoice = {ore:"stone",fiber:"fiber",shards:"crystal",seal:"seal",seals:"seal",ascensionSeal:"seal",proof:"seal",spirit:"charm",smith:"charm",god:"charm",charm:"charm"};
  function contactType(item) {
    if (item.type==="gold") return "coin";
    if (item.type==="ember") return "ember";
    if (item.type==="armor") return "plate";
    const key=item.kind || item.icon || item.type;
    if (Object.hasOwn(slotVoice,key)) return slotVoice[key];
    if (Object.hasOwn(resourceVoice,key)) return resourceVoice[key];
    if (item.type==="material" || item.type==="ore" || item.type==="stone") return "stone";
    if (String(key).includes("cuirass") || String(key).includes("armor.png")) return "plate";
    const match=String(key).match(/(?:^|blade-)(axe|dagger|mace)(?:\.webp)?$/);
    return match ? match[1] : "sword";
  }
  function contact(type, at, level, pitch=1) {
    for (const [offset,hz,decay,gain,wave] of contacts[type]) {
      if (wave==="triangle" || wave==="sine") {
        tone(hz*pitch,at+offset,decay,gain*level,wave);
      } else {
        const source=context.createBufferSource(), filter=context.createBiquadFilter();
        source.buffer=noise; filter.type=wave; filter.frequency.value=hz*pitch; filter.Q.value=.85;
        voice(source,at+offset,decay,gain*level,filter);
      }
    }
  }
  // The material speaks first. These delayed phrases leave it audible at every
  // grade, including the running third note and final dyad of the top grade.
  const resolutions = {
    magic:[[.077,1.5,.145,.029]],
    rare:[[.085,1.25,.12,.035],[.160,1.875,.176,.030]],
    unique:[[.080,1.25,.10,.033],[.152,1.5,.13,.030],[.233,2,.206,.033],[.235,2.5,.155,.014]]
  };
  const pitchCenter={sword:740,dagger:880,axe:587,mace:494,plate:523,cloth:622,jewel:1047,ember:466};
  function collect(item, secondary, at) {
    const type=contactType(item);
    const emberPitch=type==="ember" ? [1,.89,1.12,.94,1.07,.84,1.18,.97,1.06,1.14][item.n-1] || 1 : 1;
    contact(type,at,1,emberPitch);
    if (secondary) contact(contactType(secondary),at+.028,.32);
    if (!Object.hasOwn(pitchCenter,type)) return;
    const grade=item.rarity==="exotic"?"unique":item.rarity;
    if (!Object.hasOwn(resolutions,grade)) return;
    const root=pitchCenter[type]*emberPitch;
    for (const [offset,ratio,decay,gain] of resolutions[grade]) {
      tone(root*ratio,at+offset,decay,gain,type==="ember"?"triangle":"sine");
    }
  }
  // HL2 (docs/level-up-fanfare-design.md §6.3). A swell rises to its peak at 40% of its length and fades out:
  // the heal's tail climbs under the level-up chime instead of striking like a hit.
  function swell(source, at, duration, volume, filter) {
    const gain = context.createGain();
    gain.gain.value = 0.0001;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + duration * .4);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    if (filter) { source.connect(filter); filter.connect(gain); }
    else source.connect(gain);
    gain.connect(master);
    voices.add(source);
    source.onended = () => { voices.delete(source); source.disconnect(); filter?.disconnect(); gain.disconnect(); };
    source.start(at);
    source.stop(at + duration + 0.01);
  }
  // A level-up: a rising major arpeggio (no hammer contact, unlike forge-success), then the heal's tail in the same cue,
  // a triangle glide 330 → 660 Hz with a band of air sweeping upward. About 0.9 s, one per level-up kill.
  function levelUp(at) {
    [[0,523,.35,.06],[.07,659,.35,.055],[.14,784,.4,.055],[.21,1047,.75,.06],[.3,2093,.6,.016]]
      .forEach(([offset,hz,decay,gain]) => tone(hz, at + offset, decay, gain));
    const osc = context.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(330, at + .15);
    osc.frequency.exponentialRampToValueAtTime(660, at + .65);
    swell(osc, at + .15, .7, .04);
    const air = context.createBufferSource(), band = context.createBiquadFilter();
    air.buffer = noise; air.loop = true;
    band.type = "bandpass"; band.Q.value = .7;
    band.frequency.setValueAtTime(900, at + .15);
    band.frequency.exponentialRampToValueAtTime(2400, at + .7);
    swell(air, at + .15, .7, .018, band);
  }
  // A pick: the shared confirmation (784 + 1175 Hz) says it is the same event; the cell adds its own material.
  function levelPick(at, choice) {
    tone(784, at, .16, .05); tone(1175, at + .04, .22, .045);
    if (choice === "attack") {
      const source = context.createBufferSource(), filter = context.createBiquadFilter();
      source.buffer = noise; filter.type = "highpass"; filter.frequency.value = 3200;
      voice(source, at, .07, .06, filter);
      tone(1568, at + .01, .1, .02);
    } else if (choice === "life") {
      tone(262, at, .28, .05, "triangle"); tone(330, at + .012, .28, .045, "triangle");
    } else if (choice === "guard") {
      const source = context.createBufferSource(), filter = context.createBiquadFilter();
      source.buffer = noise; filter.type = "lowpass"; filter.frequency.value = 700;
      voice(source, at, .09, .1, filter);
      tone(196, at, .14, .07, "triangle");
    }
  }
  // `layered` keeps the voices that are still sounding: forest strikes can land in the same instant.
  function play(kind, delay = 0, layered = false, rarity = "", item, secondary) {
    unlock();
    if (!context) return;
    if (!layered) stop();
    try {
      const at = context.currentTime + delay;
      if (kind.startsWith("forge")) {
        if (kind === "forge-success" || kind === "forge-win") {
          hit(at, 1.15, .85);
          [587, 784, 1175, 1568].forEach((hz, i) => tone(hz, at + .12 + i * .08, .38, .055));
        } else if (kind === "forge-tap" || kind === "forge-repeat-hold") {
          // A timing input is a neutral metal contact, independent of the crafting outcome.
          hit(at, .93, .58);
        } else if (kind === "forge-hold" || kind === "forge-info") {
          hit(at, .85, .45);
          [660, 660].forEach((hz, i) => tone(hz, at + .12 + i * .18, .16, .055));
        } else if (kind === "forge-drop" || kind === "forge-loss") {
          hit(at, .7, .75);
          [392, 294, 196].forEach((hz, i) => tone(hz, at + .1 + i * .12, .22, .08, "triangle"));
        } else if (kind === "forge-destroy") {
          hit(at, .45, 1);
          [.06, .14, .23].forEach((offset, i) => hit(at + offset, 1.8 + i * .5, .35 - i * .08));
          tone(65, at + .08, .65, .13, "triangle");
        } else hit(at);
      } else if (kind === "level-up") levelUp(at);
      // The pick's cell rides in the rarity argument: play("level-pick", 0, true, "attack" | "life" | "guard").
      else if (kind === "level-pick") levelPick(at, rarity);
      else if (kind === "loot-drop") {
        // Short ground contact, softer than a weapon hit.
        tone(260,at,.07,.045,"triangle");tone(780,at+.018,.09,.025);
      } else if (kind === "loot-gold") coins(at,2);
      else if (item && (kind==="loot-gear" || kind==="loot-ember" || kind==="loot-material")) collect(item,secondary,at);
      else if (kind === "loot-gear") {
        if (Object.hasOwn(gearAccents,rarity)) accent(gearAccents[rarity],at,"sine");
        else [660,990,1320].forEach((hz,i)=>tone(hz,at+i*.035,.16,.035));
      } else if (kind === "loot-ember") {
        if (Object.hasOwn(emberAccents,rarity)) accent(emberAccents[rarity],at,"triangle");
        else [784,1175,1568].forEach((hz,i)=>tone(hz,at+i*.045,.24,.04));
      } else if (kind === "chest") { hit(at, 0.55, 0.35); coins(at + .035, 17); }
      else if (kind === "coins") coins(at, 8);
      else if (kind === "dice") { [0,.09,.21,.36].forEach(dt=>hit(at+dt,.22,.18)); tone(680,at+.56,.07,.025); }
      else if (["block", "parry", "counter", "mine"].includes(kind)) hit(at, kind === "parry" ? 1.35 : .8, .65);
      else if (kind === "miss") {
        // Air passing by: softer onset and no contact transient or low impact tone.
        const source = context.createBufferSource(), filter = context.createBiquadFilter();
        source.buffer = noise;
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(1900, at);
        filter.frequency.exponentialRampToValueAtTime(720, at + .09);
        voice(source, at, .14, .19, filter, .024);
      } else if (kind === "received") {
        // A short, low impact at the listener. Keep the player's brighter blade
        // audible even when both hits arrive within a single paint.
        const source = context.createBufferSource(), filter = context.createBiquadFilter();
        source.buffer = noise;
        filter.type = "bandpass";
        filter.frequency.value = 850;
        filter.Q.value = .85;
        voice(source, at, .095, .28, filter, .002);
        const body = context.createOscillator();
        body.type = "triangle";
        body.frequency.setValueAtTime(224, at);
        body.frequency.exponentialRampToValueAtTime(96, at + .065);
        voice(body, at, .15, .16, null, .004);
      } else if (kind === "slash") {
        const source = context.createBufferSource(), filter = context.createBiquadFilter();
        source.buffer = noise;
        filter.type = "bandpass"; filter.frequency.value = 2600; filter.Q.value = .6;
        voice(source, at, .18, .25, filter);
        tone(180, at + .045, .12, .12, "triangle");
      } else if (kind === "ascend") [392, 587, 784, 988, 1175].forEach((hz, i) => tone(hz, at + i * .09, .65, .075));
      else if (kind === "bell") [1175, 2832, 3510].forEach((hz, i) => tone(hz, at, .85, .07 / (i + 1)));
      else (kind === "loss" ? [330, 233] : kind === "win" ? [470, 705, 940] : [535])
        .forEach((hz, i) => tone(hz, at + i * .065, .2, .055, i ? "sine" : "triangle"));
    } catch { stop(); }
  }
  return { unlock, play, stop };
})();
