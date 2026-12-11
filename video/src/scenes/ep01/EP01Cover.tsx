import React from "react";
import { BeijingStage } from "../../ep01/BeijingStage";
import { MANIFEST, originById } from "../../ep01/data";

const XIDAN = originById("xidan");

export const EP01Cover: React.FC = () => {
  return (
    <div
      style={{
        position: "relative",
        width: 1920,
        height: 1080,
        background: "#060B16",
        overflow: "hidden",
        fontFamily: "'Noto Sans SC', Inter, sans-serif",
      }}
    >
      {/* Clean full-bleed BeijingStage with ALL 5 Beijing ring roads (2nd - 6th Ring) lit */}
      <BeijingStage
        manifest={MANIFEST}
        origin={XIDAN}
        hour={17}
        spreadMin={60}
        refHour={3}
        refOpacity={0.96}
        cameraScale={1.06}
        cameraPan={[295, 10]}
        cameraPitch={10}
        cameraYaw={-3}
        timeSec={41.2}
        hud="none"
        ringHighlights={{
          ring2: 0.72,
          ring3: 0.76,
          ring4: 0.82,
          ring5: 0.96,
          ring6: 0.82,
        }}
      />

      {/* Left cinematic dark gradient scrim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(90deg, rgba(4,8,18,0.92) 0%, rgba(4,8,18,0.78) 36%, rgba(4,8,18,0.16) 58%, rgba(4,8,18,0.0) 76%)",
          pointerEvents: "none",
        }}
      />

      {/* Pure editorial bold typography (zero AI-style pills or boxes) */}
      <div
        style={{
          position: "absolute",
          left: 96,
          top: 0,
          bottom: 0,
          width: 980,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          zIndex: 10,
        }}
      >
        {/* Main bold headline: highlight "北京" in luminous ice-blue + "30多倍" in vivid coral */}
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 14,
            lineHeight: 1.05,
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              fontSize: 94,
              fontWeight: 800,
              color: "#E2E8F0",
              letterSpacing: 2,
              textShadow: "0 10px 40px rgba(0,0,0,0.85)",
            }}
          >
            晚高峰的
          </span>
          <span
            style={{
              fontSize: 122,
              fontWeight: 900,
              letterSpacing: 4,
              background: "linear-gradient(180deg, #E0F2FE 0%, #7DD3FC 42%, #38BDF8 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              filter: "drop-shadow(0 10px 30px rgba(56, 189, 248, 0.55))",
            }}
          >
            北京
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 14,
            marginTop: 12,
            lineHeight: 1.02,
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              fontSize: 96,
              fontWeight: 800,
              color: "#F8FAFC",
              letterSpacing: 2,
              whiteSpace: "nowrap",
              textShadow: "0 10px 40px rgba(0,0,0,0.85)",
            }}
          >
            缩小了
          </span>
          <span
            style={{
              fontSize: 206,
              fontWeight: 900,
              fontFamily: "Inter, 'Noto Sans SC', sans-serif",
              background: "linear-gradient(180deg, #FF8A98 0%, #FB4B62 60%, #E11D48 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              filter: "drop-shadow(0 12px 36px rgba(244, 63, 94, 0.65))",
              letterSpacing: -6,
              whiteSpace: "nowrap",
            }}
          >
            30
          </span>
          <span
            style={{
              fontSize: 92,
              fontWeight: 800,
              color: "#FB7185",
              whiteSpace: "nowrap",
              textShadow: "0 10px 32px rgba(244, 63, 94, 0.5)",
            }}
          >
            多倍？
          </span>
        </div>

        {/* Clean borderless numeric contrast */}
        <div
          style={{
            marginTop: 52,
            display: "inline-flex",
            alignItems: "center",
            gap: 24,
            whiteSpace: "nowrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span
              style={{
                fontSize: 58,
                fontWeight: 800,
                color: "#38bdf8",
                fontFamily: "Inter, sans-serif",
                textShadow: "0 6px 24px rgba(56,189,248,0.35)",
              }}
            >
              8,928
            </span>
            <span style={{ fontSize: 28, color: "rgba(186,230,253,0.85)", fontWeight: 600 }}>km²</span>
          </div>
          <span style={{ fontSize: 42, color: "rgba(148,163,184,0.72)", fontWeight: 700 }}>→</span>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span
              style={{
                fontSize: 64,
                fontWeight: 900,
                color: "#fb7185",
                fontFamily: "Inter, sans-serif",
                textShadow: "0 6px 24px rgba(251,113,133,0.4)",
              }}
            >
              237
            </span>
            <span style={{ fontSize: 28, color: "rgba(254,205,211,0.88)", fontWeight: 600 }}>km²</span>
          </div>
        </div>
      </div>
    </div>
  );
};
