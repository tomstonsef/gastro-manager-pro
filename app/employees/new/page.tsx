import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { EmployeeForm } from "@/app/employees/EmployeeForm";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { canAssignRole, canManageEmployees, canSeeSalary } from "@/lib/permissions";
import { assignableRoles } from "@/lib/employee-input";
import { listAssignableLocations } from "@/lib/staff";

export const dynamic = "force-dynamic";

export default async function NewEmployeePage() {
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageEmployees(user.role)) redirect("/");
    const locations = await listAssignableLocations(user);
    const roles = assignableRoles.filter((role) => canAssignRole(user.role, role));
    return (
      <AppShell user={user} active="employees" crumb="Novi zaposlenik">
        <div className="eyebrow">ZAPOSLENICI</div>
        <h1 className="page-title">Dodajte zaposlenika.</h1>
        <p className="lead">PIN od 4 do 6 znamenki bit će pohranjen kao sažetak. Zaposlenik pripada samo ovoj tvrtki.</p>
        {locations.length === 0 ? (
          <p className="empty-note">Najprije dodajte aktivnu lokaciju.</p>
        ) : (
          <EmployeeForm
            values={{
              fullName: "",
              email: "",
              phone: "",
              jobTitle: "",
              oib: "",
              dateOfBirth: "",
              locationId: locations[0]?.id ?? "",
              locationIds: locations[0]?.id ? [locations[0].id] : [],
              role: "EMPLOYEE",
              contractType: "",
              startedOn: "",
              endedOn: "",
              salary: "",
              status: "ACTIVE",
            }}
            locations={locations}
            roles={roles}
            showSalary={canSeeSalary(user.role)}
          />
        )}
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("employees/new", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Dodavanje zaposlenika treba migraciju faze 2." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
