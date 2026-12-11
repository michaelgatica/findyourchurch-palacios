import { AdminNav } from "@/components/admin/admin-nav";
import { AdminSignOutButton } from "@/components/admin/admin-signout-button";
import { getNonProductionEnvironmentLabel } from "@/lib/app-environment";

interface AdminShellProps {
  adminName: string;
  adminEmail?: string;
  children: React.ReactNode;
}

export function AdminShell({ adminName, adminEmail, children }: AdminShellProps) {
  const nonProductionLabel = getNonProductionEnvironmentLabel();

  return (
    <section className="shell page-section admin-page">
      <div className="admin-shell">
        {nonProductionLabel ? (
          <div className="nonproduction-banner" role="status">
            {nonProductionLabel} environment - use fictitious test data only
          </div>
        ) : null}

        <div className="admin-shell__header">
          <div>
            <p className="eyebrow eyebrow--gold">Internal Admin Portal</p>
            <p className="admin-shell__title">Find Your Church Admin</p>
            <p className="supporting-text">
              Signed in as {adminName}
              {adminEmail ? ` (${adminEmail})` : ""}.
            </p>
          </div>

          <AdminSignOutButton />
        </div>

        <AdminNav />

        {children}
      </div>
    </section>
  );
}
