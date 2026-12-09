import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

// Finance reviews payments; Admin sees the reports (doc 6.2: "Admin … sees all reports").
export default async function FinanceLayout({ children }: LayoutProps<"/finance">) {
  const session = await requireRole("Finance", "Admin");
  const nav =
    session.role === "Finance"
      ? [{ href: "/finance", label: "Payments review" }, { href: "/finance/reports", label: "Reports" }]
      : [{ href: "/finance/reports", label: "Reports" }];
  return (
    <AppShell session={session} workspace={session.role === "Finance" ? "Finance workspace" : "Admin workspace"} nav={nav}>
      {children}
    </AppShell>
  );
}
