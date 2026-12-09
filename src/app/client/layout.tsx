import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/session";

export default async function ClientLayout({ children }: LayoutProps<"/client">) {
  const session = await requireRole("Client");
  return (
    <AppShell
      session={session}
      workspace="Client workspace"
      nav={[
        { href: "/client", label: "Dashboard" },
        { href: "/client/book", label: "New booking" },
        { href: "/client/bookings", label: "Booking details" },
        { href: "/client/payments", label: "My payments" },
      ]}
    >
      {children}
    </AppShell>
  );
}
