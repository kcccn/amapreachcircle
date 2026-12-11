import React from "react";
import { Audio, Sequence, staticFile } from "remotion";
import { CW_ACTS } from "./beats";
import { ScenePrologue } from "./ScenePrologue";
import { SceneAct1Huitian } from "./SceneAct1Huitian";
import { SceneAct2Dinner } from "./SceneAct2Dinner";
import { SceneAct3Airport } from "./SceneAct3Airport";
import { SceneAct4Finale } from "./SceneAct4Finale";

export const CommuteWarsRoot: React.FC = () => {
  const { prologue, act1_huitian, act2_dinner, act3_airport, act4_finale } = CW_ACTS;

  const pDur = prologue.endFrame - prologue.startFrame;
  const a1Dur = act1_huitian.endFrame - act1_huitian.startFrame;
  const a2Dur = act2_dinner.endFrame - act2_dinner.startFrame;
  const a3Dur = act3_airport.endFrame - act3_airport.startFrame;
  const a4Dur = act4_finale.endFrame - act4_finale.startFrame;

  const a3PianoLocal = act3_airport.pianoInFrame - act3_airport.startFrame;
  const a3BoomLocal = act3_airport.boomFrame - act3_airport.startFrame;

  const act2CollisionGlobal = act2_dinner.startFrame + 681;
  const act3LandGlobal = act3_airport.startFrame + 820;

  return (
    <div style={{ position: "absolute", inset: 0, background: "#060911", overflow: "hidden" }}>
      {/* Master Beat-Cut BGM: 《il vento d'oro》 */}
      <Audio src={staticFile("commute_wars/bgm_cut.mp3")} volume={0.88} />

      {/* Synchronized SFX */}
      <Sequence from={208} durationInFrames={30}>
        <Audio src={staticFile("commute_wars/sfx/whoosh_cut.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={act1_huitian.startFrame} durationInFrames={45}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.95} />
      </Sequence>
      <Sequence from={act1_huitian.startFrame + 78} durationInFrames={40}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={act1_huitian.startFrame + 150} durationInFrames={25}>
        <Audio src={staticFile("commute_wars/sfx/radar_ping.wav")} volume={0.65} />
      </Sequence>
      <Sequence from={act1_huitian.startFrame + 220} durationInFrames={30}>
        <Audio src={staticFile("commute_wars/sfx/alarm_pulse.wav")} volume={0.6} />
      </Sequence>
      <Sequence from={act1_huitian.startFrame + 380} durationInFrames={40}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.72} />
      </Sequence>

      <Sequence from={act2_dinner.startFrame} durationInFrames={40}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.75} />
      </Sequence>
      <Sequence from={act2_dinner.startFrame + 243} durationInFrames={25}>
        <Audio src={staticFile("commute_wars/sfx/whoosh_cut.wav")} volume={0.8} />
      </Sequence>
      <Sequence from={act2CollisionGlobal} durationInFrames={40}>
        <Audio src={staticFile("commute_wars/sfx/collision_spark.wav")} volume={0.95} />
      </Sequence>

      <Sequence from={act3_airport.startFrame} durationInFrames={55}>
        <Audio src={staticFile("commute_wars/sfx/chime.wav")} volume={0.95} />
      </Sequence>
      <Sequence from={act3_airport.pianoInFrame} durationInFrames={25}>
        <Audio src={staticFile("commute_wars/sfx/whoosh_cut.wav")} volume={0.7} />
      </Sequence>
      <Sequence from={act3_airport.boomFrame} durationInFrames={45}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.92} />
      </Sequence>
      <Sequence from={act3LandGlobal} durationInFrames={55}>
        <Audio src={staticFile("commute_wars/sfx/chime.wav")} volume={0.95} />
      </Sequence>
      <Sequence from={act3LandGlobal + 16} durationInFrames={15}>
        <Audio src={staticFile("commute_wars/sfx/wechat_pop.wav")} volume={0.9} />
      </Sequence>
      <Sequence from={act3LandGlobal + 56} durationInFrames={15}>
        <Audio src={staticFile("commute_wars/sfx/wechat_pop.wav")} volume={0.9} />
      </Sequence>

      <Sequence from={act4_finale.startFrame + 120} durationInFrames={40}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.7} />
      </Sequence>
      <Sequence from={act4_finale.startFrame + 225} durationInFrames={40}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.82} />
      </Sequence>
      <Sequence from={act4_finale.startFrame + 330} durationInFrames={45}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.95} />
      </Sequence>
      <Sequence from={act4_finale.startFrame + 575} durationInFrames={45}>
        <Audio src={staticFile("commute_wars/sfx/impact_drop.wav")} volume={0.88} />
      </Sequence>

      {/* Visual Acts (All powered by 3x supersampled 2.5D BeijingStage) */}
      <Sequence from={prologue.startFrame} durationInFrames={pDur}>
        <ScenePrologue globalOffset={prologue.startFrame} />
      </Sequence>

      <Sequence from={act1_huitian.startFrame} durationInFrames={a1Dur}>
        <SceneAct1Huitian globalOffset={act1_huitian.startFrame} durationFrames={a1Dur} />
      </Sequence>

      <Sequence from={act2_dinner.startFrame} durationInFrames={a2Dur}>
        <SceneAct2Dinner globalOffset={act2_dinner.startFrame} durationFrames={a2Dur} />
      </Sequence>

      <Sequence from={act3_airport.startFrame} durationInFrames={a3Dur}>
        <SceneAct3Airport
          globalOffset={act3_airport.startFrame}
          pianoInLocal={a3PianoLocal}
          boomLocal={a3BoomLocal}
          durationFrames={a3Dur}
        />
      </Sequence>

      <Sequence from={act4_finale.startFrame} durationInFrames={a4Dur}>
        <SceneAct4Finale globalOffset={act4_finale.startFrame} durationFrames={a4Dur} />
      </Sequence>
    </div>
  );
};
