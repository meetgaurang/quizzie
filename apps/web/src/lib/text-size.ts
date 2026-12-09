import { useEffect, useState } from "react";

export const TEXT_SIZES = ["default", "large", "larger"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const TEXT_SIZE_LABELS: Record<TextSize, string> = {
  default: "Default",
  large: "Large",
  larger: "Larger",
};

const STORAGE_KEY = "quizzie-text-size";
const ROOT_FONT_SIZES: Record<TextSize, string> = { default: "", large: "112.5%", larger: "125%" };

export const TEXT_SIZE_BOOT_SCRIPT = `(function(){try{var s=${JSON.stringify(ROOT_FONT_SIZES)}[localStorage.getItem(${JSON.stringify(STORAGE_KEY)})];if(s)document.documentElement.style.fontSize=s;}catch(e){}})();`;

function readTextSize(): TextSize {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return TEXT_SIZES.find((value) => value === stored) ?? "default";
  } catch {
    return "default";
  }
}

export function useTextSize() {
  const [size, setSize] = useState<TextSize>(readTextSize);

  useEffect(() => {
    document.documentElement.style.fontSize = ROOT_FONT_SIZES[size];
  }, [size]);

  function choose(next: TextSize) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    setSize(next);
  }

  return [size, choose] as const;
}
