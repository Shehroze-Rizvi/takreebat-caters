import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

export default async function ManagerLayout({ children }: LayoutProps<"/manager">) {
  const session = await requireRole("Event Manager");
  return (
    <AppShell
      session={session}
      workspace="Events workspace"
      nav={[
        { href: "/manager", label: "Dashboard" },
        { href: "/manager/events/new", label: "Create / edit event" },
      ]}
    >
      {children}
    </AppShell>
  );
}
