import type { Account } from "@quizzie/contract";
import { type FormEvent, useMemo, useState } from "react";
import { SearchableSelect } from "@/components/searchable-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText, saveDetails } from "@/lib/api";
import { countryOptions, detectedTimeZone, timeZoneOptions } from "@/lib/regions";

type Props = { account: Account; onSaved: () => Promise<void>; onCancel?: () => void };

function optionalText(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text === "" ? null : text;
}

export function DetailsForm({ account, onSaved, onCancel }: Props) {
  const [country, setCountry] = useState(account.country);
  const [timeZone, setTimeZone] = useState(account.timeZone ?? detectedTimeZone());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countries = useMemo(countryOptions, []);
  const timeZones = useMemo(() => timeZoneOptions([account.timeZone, detectedTimeZone()]), [account.timeZone]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const firstName = optionalText(form.get("firstName"));
    if (!firstName || !country || !timeZone) {
      setError("Fill in your first name, country and time zone.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await saveDetails({
        firstName,
        lastName: optionalText(form.get("lastName")),
        city: optionalText(form.get("city")),
        country,
        timeZone,
      });
      await onSaved();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="firstName">First name</Label>
          <Input
            id="firstName"
            name="firstName"
            autoComplete="given-name"
            maxLength={50}
            defaultValue={account.firstName ?? ""}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="lastName">
            Last name <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="lastName"
            name="lastName"
            autoComplete="family-name"
            maxLength={50}
            defaultValue={account.lastName ?? ""}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="city">
          City <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input id="city" name="city" autoComplete="address-level2" maxLength={100} defaultValue={account.city ?? ""} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="country">Country</Label>
        <SearchableSelect
          id="country"
          options={countries}
          value={country}
          onChange={setCountry}
          placeholder="Search for your country"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="timeZone">Time zone</Label>
        <SearchableSelect
          id="timeZone"
          options={timeZones}
          value={timeZone}
          onChange={setTimeZone}
          placeholder="Search for your time zone"
        />
        <p className="text-xs text-muted-foreground">Used to show when your children took their quizzes.</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
