import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ChildMessage, ChildShell } from "@/components/child-shell";
import { Button } from "@/components/ui/button";
import { ApiError, errorText } from "@/lib/api";
import { getAccessToken, signOut } from "@/lib/auth";
import { checkDeviceLink, currentDeviceChild, setUpThisDevice } from "@/lib/child-api";

export const Route = createFileRoute("/device/$token")({
  loader: async ({ params }) => {
    const [link, currentChild, parentToken] = await Promise.all([
      checkDeviceLink(params.token).catch((error: unknown) => {
        if (error instanceof ApiError && error.code === "link_not_usable") return null;
        throw error;
      }),
      currentDeviceChild(),
      getAccessToken(),
    ]);
    return { childName: link?.childName ?? null, currentChild, parentSignedIn: parentToken !== null };
  },
  component: SetUpDevicePage,
});

function SetUpDevicePage() {
  const { token } = Route.useParams();
  const { childName, currentChild, parentSignedIn } = Route.useLoaderData();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!childName) {
    return (
      <ChildShell>
        <ChildMessage title="This link doesn't work any more">
          <p>Ask your parent for the latest one.</p>
        </ChildMessage>
      </ChildShell>
    );
  }

  if (currentChild === childName && !parentSignedIn) {
    return (
      <ChildShell>
        <ChildMessage title={`This device is already set up for ${childName}`}>
          <Button className="h-12 w-full max-w-64 text-base" nativeButton={false} render={<Link to="/child" />}>
            Go to {childName}'s quizzes
          </Button>
        </ChildMessage>
      </ChildShell>
    );
  }

  async function setUp() {
    setPending(true);
    setError(null);
    try {
      await setUpThisDevice(token);
      if (parentSignedIn) await signOut({ everywhere: false });
      await navigate({ to: "/child", replace: true });
    } catch (caught) {
      setError(errorText(caught));
      setPending(false);
    }
  }

  return (
    <ChildShell>
      <ChildMessage title={`Set up this device for ${childName}`}>
        <p>{childName} can then take quizzes on this device. It stays signed in until it's signed out.</p>
        {currentChild && currentChild !== childName && (
          <p>
            This device is set up for {currentChild} now. It will switch to {childName}.
          </p>
        )}
        {parentSignedIn && (
          <p>
            You're signed in as a parent on this device. Setting it up for {childName} signs you out here, so{" "}
            {childName} can't open your account.
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button className="h-12 w-full max-w-64 text-base" onClick={() => void setUp()} disabled={pending}>
          {pending ? "Setting up…" : `Set up for ${childName}`}
        </Button>
      </ChildMessage>
    </ChildShell>
  );
}
