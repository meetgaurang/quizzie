import { createFileRoute, Link } from "@tanstack/react-router";
import { AppHeader, CrumbPage, PageBody, PageTitle } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { countryName, timeZoneLabel } from "@/lib/regions";
import { useAccount } from "@/lib/use-account";

export const Route = createFileRoute("/_app/account")({
  component: AccountPage,
});

function AccountPage() {
  const account = useAccount();
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ");
  const details: [string, string | null][] = [
    ["Email", account.email],
    ["Name", name || null],
    ["City", account.city],
    ["Country", account.country && countryName(account.country)],
    ["Time zone", account.timeZone && timeZoneLabel(account.timeZone)],
  ];

  return (
    <>
      <AppHeader>
        <CrumbPage>Account</CrumbPage>
      </AppHeader>
      <PageBody>
        <PageTitle
          title="Account"
          description="Your sign-in and where you are."
          badge={account.isAppOwner && <Badge>App owner</Badge>}
          actions={
            <Button variant="outline" nativeButton={false} render={<Link to="/details" />}>
              Edit
            </Button>
          }
        />
        <Card>
          <CardContent>
            <dl className="grid grid-cols-[6rem_1fr] gap-x-4 gap-y-3 text-sm sm:grid-cols-[8rem_1fr]">
              {details.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words">
                    {value ?? <span className="text-muted-foreground">Not set</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </PageBody>
    </>
  );
}
