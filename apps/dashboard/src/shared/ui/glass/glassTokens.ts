export type GlassTone = "light" | "dark";
export type GlassIntensity = "soft" | "medium" | "strong";

export const glassText = {
  light: {
    title: "rgba(24,14,52,.98)",
    body: "rgba(52,38,92,.86)",
    sub: "rgba(62,45,105,.82)",
    icon: "rgba(82,62,135,.90)",
  },
  dark: {
    title: "rgba(31,16,58,.92)",
    body: "rgba(48,30,86,.86)",
    sub: "rgba(245,242,255,.72)",
    icon: "rgba(96,78,138,.72)",
  },
};

export const glassShadow = {
  tile: `
    inset 0 1px 0 rgba(255,255,255,.55),
    inset 0 -1px 0 rgba(255,255,255,.08),
    0 10px 26px rgba(18,18,35,.05)
  `,
  panel: `
    inset 0 1px 0 rgba(255,255,255,.60),
    inset 0 -1px 0 rgba(255,255,255,.10),
    0 16px 34px rgba(18,18,35,.07)
  `,
  modal: `
    inset 0 1px 0 rgba(255,255,255,.72),
    inset 0 -1px 0 rgba(255,255,255,.10),
    0 28px 80px rgba(25,18,60,.18)
  `,
};

export const glassOverlay = {
  modal: {
    background: "rgba(20,10,40,.08)",
    backdropFilter: "blur(5px) saturate(130%)",
  },
  drawer: {
    background: "rgba(20,20,28,.06)",
    backdropFilter: "blur(8px) saturate(120%)",
  },
};
