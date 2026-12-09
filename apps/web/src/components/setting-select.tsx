import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function itemsFrom<T extends string>(labels: Record<T, string>) {
  return (Object.entries(labels) as [T, string][]).map(([value, label]) => ({ value, label }));
}

export function SettingSelect<T extends string>({
  id,
  label,
  hint,
  labels,
  value,
  onChange,
  className = "w-full sm:w-80",
  disabled = false,
}: {
  id: string;
  label: string;
  hint?: string;
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  const items = itemsFrom(labels);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select items={items} value={value} onValueChange={(next) => next && onChange(next)} disabled={disabled}>
        <SelectTrigger id={id} className={className}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
