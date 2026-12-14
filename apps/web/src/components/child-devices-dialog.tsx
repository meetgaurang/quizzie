import { type ChildDevice, type ChildProfile, MAX_DEVICE_NAME_LENGTH } from "@quizzie/contract";
import { CheckIcon, CopyIcon, RotateCcwIcon, Share2Icon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { QrCode } from "@/components/qr-code";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, getDeviceLink, listDevices, renameDevice, resetDeviceLink, signOutDevice } from "@/lib/api";

function dayText(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "today";
  if (date.toDateString() === yesterday.toDateString()) return "yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function ChildDevicesDialog({ profile }: { profile: ChildProfile }) {
  const [devices, setDevices] = useState<ChildDevice[] | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setPending(false);
    }
  }

  function onOpenChange(open: boolean) {
    setCopied(false);
    setConfirmingReset(false);
    setError(null);
    if (!open) return;
    void run(async () => {
      const [link, list] = await Promise.all([getDeviceLink(profile.profileId), listDevices(profile.profileId)]);
      setToken(link);
      setDevices(list);
    });
  }

  const resetLink = () =>
    run(async () => {
      setToken(await resetDeviceLink(profile.profileId));
      setCopied(false);
      setConfirmingReset(false);
    });

  const signOut = (deviceId: string) => run(async () => setDevices(await signOutDevice(profile.profileId, deviceId)));

  async function copy(url: string) {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  const link = token && `${window.location.origin}/device/${token}`;

  return (
    <Dialog onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}>Devices</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{profile.name}'s devices</DialogTitle>
          <DialogDescription>
            Scan the code with {profile.name}'s tablet, phone or computer, or open the link on it. Use it on as many
            devices as you like.
          </DialogDescription>
        </DialogHeader>

        {link && (
          <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3">
            <QrCode
              value={link}
              label={`QR code to set up ${profile.name}'s device`}
              className="size-44 self-center rounded-md"
            />
            <Input readOnly value={link} aria-label="Setup link" onFocus={(event) => event.target.select()} />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void copy(link)}>
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy link"}
              </Button>
              {canShare && (
                <Button
                  variant="outline"
                  onClick={() => void navigator.share({ title: "Quizzie", url: link }).catch(() => undefined)}
                >
                  <Share2Icon />
                  Share
                </Button>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Anyone with this link can sign in as {profile.name}. Share it only with {profile.name}'s devices.
            </p>
            {confirmingReset ? (
              <div className="flex flex-col gap-2 rounded-md border border-destructive/40 p-3">
                <p className="text-sm">
                  The current link and code stop working. Devices already set up stay signed in.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="destructive" onClick={() => void resetLink()} disabled={pending}>
                    {pending ? "Resetting…" : "Reset link"}
                  </Button>
                  <Button variant="outline" onClick={() => setConfirmingReset(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="ghost" size="sm" className="self-start" onClick={() => setConfirmingReset(true)}>
                <RotateCcwIcon />
                Reset link
              </Button>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Signed in</h3>
          {devices === null ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : devices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No devices yet.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {devices.map((device) => (
                <DeviceRow
                  key={device.deviceId}
                  device={device}
                  pending={pending}
                  onRename={(name) =>
                    run(async () => setDevices(await renameDevice(profile.profileId, device.deviceId, name)))
                  }
                  onSignOut={() => void signOut(device.deviceId)}
                />
              ))}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}

type DeviceRowProps = {
  device: ChildDevice;
  pending: boolean;
  onRename: (name: string) => Promise<void>;
  onSignOut: () => void;
};

function DeviceRow({ device, pending, onRename, onSignOut }: DeviceRowProps) {
  const [draft, setDraft] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const name = draft?.trim();
    if (name && name !== device.name) await onRename(name);
    setDraft(null);
  }

  if (draft !== null) {
    return (
      <li className="px-3 py-2">
        <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => void save(event)}>
          <Input
            className="min-w-40 flex-1"
            value={draft}
            maxLength={MAX_DEVICE_NAME_LENGTH}
            aria-label="Device name"
            autoFocus
            onFocus={(event) => event.target.select()}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={pending || draft.trim() === ""}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
      <span className="flex min-w-40 flex-1 flex-col text-sm">
        <span className="font-medium break-words">{device.name}</span>
        <span className="text-muted-foreground">
          Set up {dayText(device.createdAt)} · last used {dayText(device.lastUsedAt)}
        </span>
      </span>
      <span className="flex gap-1">
        <Button variant="ghost" size="sm" onClick={() => setDraft(device.name)} disabled={pending}>
          Rename
        </Button>
        <Button variant="outline" size="sm" onClick={onSignOut} disabled={pending}>
          Sign out
        </Button>
      </span>
    </li>
  );
}
