import { MonitorIcon, MoonIcon, SunIcon, TypeIcon } from "lucide-react";
import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { TEXT_SIZE_LABELS, TEXT_SIZES, useTextSize } from "@/lib/text-size";
import { THEME_PREFERENCES, useThemePreference } from "@/lib/theme";

const THEME_OPTIONS = {
  light: { label: "Light", icon: SunIcon },
  dark: { label: "Dark", icon: MoonIcon },
  system: { label: "Match device", icon: MonitorIcon },
} as const;

const TEXT_SIZE_ICON_CLASSES = { default: "size-3", large: "size-3.5", larger: "size-4" } as const;

export function DisplayMenuGroups() {
  const [theme, setTheme] = useThemePreference();
  const [textSize, setTextSize] = useTextSize();
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => {
            const next = THEME_PREFERENCES.find((option) => option === value);
            if (next) setTheme(next);
          }}
        >
          {THEME_PREFERENCES.map((option) => {
            const { label, icon: Icon } = THEME_OPTIONS[option];
            return (
              <DropdownMenuRadioItem key={option} value={option} closeOnClick>
                <Icon />
                {label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>Text size</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={textSize}
          onValueChange={(value) => {
            const next = TEXT_SIZES.find((option) => option === value);
            if (next) setTextSize(next);
          }}
        >
          {TEXT_SIZES.map((option) => (
            <DropdownMenuRadioItem key={option} value={option} closeOnClick>
              <TypeIcon className={TEXT_SIZE_ICON_CLASSES[option]} />
              {TEXT_SIZE_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
    </>
  );
}
