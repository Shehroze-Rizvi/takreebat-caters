import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

export default async function CateringLayout({ children }: LayoutProps<"/catering">) {
  const session = await requireRole("Catering Manager");
  return (
    <AppShell session={session} workspace="Catering workspace" nav={[{ href: "/catering", label: "Catering orders", match: ["/catering/orders"] }]}>
      {children}
    </AppShell>
  );
}
