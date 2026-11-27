export type BackdropId = "watermark" | "platform" | "library";

export interface Backdrop {
  id: BackdropId;
  label: string;
  hint: string;
  url: string;
}

export const backdrops: Backdrop[] = [
  {
    id: "watermark",
    label: "Legal watermark",
    hint: "Pale scales and courthouse columns",
    url: "/backgrounds/legal-watermark.png",
  },
  {
    id: "platform",
    label: "Platform wash",
    hint: "Clean neutral surface",
    url: "/backgrounds/platform-wash.jpg",
  },
  {
    id: "library",
    label: "Law library",
    hint: "Photographic shelf",
    url: "/backgrounds/law-library.jpg",
  },
];

export const defaultBackdrop: BackdropId = "watermark";

export function isBackdropId(value: unknown): value is BackdropId {
  return typeof value === "string" && backdrops.some((b) => b.id === value);
}
