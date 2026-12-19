import type { ChildProfile } from "@quizzie/contract";
import { type FormEvent, useState } from "react";
import { BirthYearField, childInputFrom } from "@/components/child-profile-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, updateProfile } from "@/lib/api";

type Props = { profile: ChildProfile; onSaved: () => Promise<void> };

export function ChildDetailsForm({ profile, onSaved }: Props) {
  const [birthYear, setBirthYear] = useState<string | null>(String(profile.birthYear));
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const read = childInputFrom(event.currentTarget, birthYear);
    if ("error" in read) return setError(read.error);
    setPending(true);
    setSaved(false);
    setError(null);
    try {
      await updateProfile(profile.profileId, read.input);
      await onSaved();
      setSaved(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      onChange={() => setSaved(false)}
      className="flex max-w-md flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="child-name">Name</Label>
        <Input id="child-name" name="name" maxLength={50} defaultValue={profile.name} required />
      </div>
      <BirthYearField
        id="child-birth-year"
        value={birthYear}
        onChange={(value) => {
          setBirthYear(value);
          setSaved(false);
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {saved && <span className="text-sm text-muted-foreground">Saved</span>}
      </div>
    </form>
  );
}
