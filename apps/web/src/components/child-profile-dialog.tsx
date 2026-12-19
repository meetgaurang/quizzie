import { birthYearRange, type ChildProfileInput, type MeResponse } from "@quizzie/contract";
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
import { addProfile, errorText } from "@/lib/api";

function birthYearItems() {
  const { earliest, latest } = birthYearRange();
  return Array.from({ length: latest - earliest + 1 }, (_, index) => {
    const year = String(latest - index);
    return { value: year, label: year };
  });
}

type BirthYearProps = { id: string; value: string | null; onChange: (value: string | null) => void };

export function BirthYearField({ id, value, onChange }: BirthYearProps) {
  const items = birthYearItems();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Birth year</Label>
      <Select items={items} value={value} onValueChange={(next) => onChange(next)}>
        <SelectTrigger id={id} className="w-full">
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
        We need their age to suggest quizzes that suit them and to have AI grade their written answers at the right
        level for their age.
      </p>
    </div>
  );
}

type ChildInputRead = { error: string } | { input: ChildProfileInput };

export function childInputFrom(form: HTMLFormElement, birthYear: string | null): ChildInputRead {
  const name = String(new FormData(form).get("name") ?? "").trim();
  if (!name) return { error: "Enter a name." };
  if (!birthYear) return { error: "Choose the year they were born." };
  return { input: { name, birthYear: Number(birthYear) } };
}

type Props = { trigger: ReactElement; children: ReactNode; onAdded: (me: MeResponse) => Promise<void> };

export function ChildProfileDialog({ trigger, children, onAdded }: Props) {
  const [open, setOpen] = useState(false);
  const [birthYear, setBirthYear] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setBirthYear(null);
      setError(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const read = childInputFrom(event.currentTarget, birthYear);
    if ("error" in read) return setError(read.error);
    setPending(true);
    setError(null);
    try {
      const me = await addProfile(read.input);
      setOpen(false);
      await onAdded(me);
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
            <DialogTitle>Add a child</DialogTitle>
            <DialogDescription>A first name or nickname is enough to tell your children apart.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="child-name">Name</Label>
            <Input id="child-name" name="name" maxLength={50} required />
          </div>
          <BirthYearField id="child-birth-year" value={birthYear} onChange={setBirthYear} />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Add child"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
