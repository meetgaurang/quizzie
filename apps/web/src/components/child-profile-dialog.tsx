import { birthYearRange, type ChildProfile } from "@quizzie/contract";
import { type FormEvent, type ReactElement, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addProfile, errorText, updateProfile } from "@/lib/api";

function birthYearItems() {
  const { earliest, latest } = birthYearRange();
  return Array.from({ length: latest - earliest + 1 }, (_, index) => {
    const year = String(latest - index);
    return { value: year, label: year };
  });
}

type Props = { profile?: ChildProfile; trigger: ReactElement; children: ReactNode; onSaved: () => Promise<void> };

export function ChildProfileDialog({ profile, trigger, children, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const [birthYear, setBirthYear] = useState<string | null>(profile ? String(profile.birthYear) : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = birthYearItems();

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setBirthYear(profile ? String(profile.birthYear) : null);
      setError(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name) return setError("Enter a name.");
    if (!birthYear) return setError("Choose the year they were born.");
    const input = { name, birthYear: Number(birthYear) };
    setPending(true);
    setError(null);
    try {
      await (profile ? updateProfile(profile.profileId, input) : addProfile(input));
      await onSaved();
      setOpen(false);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={trigger}>{children}</DialogTrigger>
      <DialogContent>
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{profile ? `Edit ${profile.name}` : "Add a child"}</DialogTitle>
            <DialogDescription>A first name or nickname is enough to tell your children apart.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="child-name">Name</Label>
            <Input id="child-name" name="name" maxLength={50} defaultValue={profile?.name ?? ""} required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="child-birth-year">Birth year</Label>
            <Select items={items} value={birthYear} onValueChange={(value) => setBirthYear(value)}>
              <SelectTrigger id="child-birth-year" className="w-full">
                <SelectValue placeholder="Choose a year" />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              We need their age to suggest quizzes that suit them and to have AI grade their written answers at the
              right level for their age.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : profile ? "Save" : "Add child"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
