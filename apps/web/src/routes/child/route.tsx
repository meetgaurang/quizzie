import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ChildLayout } from "@/components/child-layout";
import { ChildMessage, ChildShell } from "@/components/child-shell";
import { Button } from "@/components/ui/button";
import { DeviceSignedOutError, getChildHome } from "@/lib/child-api";

export const Route = createFileRoute("/child")({
  loader: async () => {
    try {
      return await getChildHome();
    } catch (error) {
      if (error instanceof DeviceSignedOutError) return null;
      throw error;
    }
  },
  component: ChildRoute,
});

function ChildRoute() {
  const home = Route.useLoaderData();
  if (!home) {
    return (
      <ChildShell>
        <ChildMessage title="This device isn't set up yet">
          <p>Ask your parent to set it up from the Children page in Quizzie.</p>
          <Button variant="outline" nativeButton={false} render={<Link to="/sign-in" />}>
            I'm a parent: sign in
          </Button>
        </ChildMessage>
      </ChildShell>
    );
  }
  return (
    <ChildLayout home={home}>
      <Outlet />
    </ChildLayout>
  );
}
