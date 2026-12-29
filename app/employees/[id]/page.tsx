import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { EmployeeDocumentForm } from "@/app/employees/EmployeeDocumentForm";
import { EmployeeDocuments } from "@/app/employees/EmployeeDocuments";
import { EmployeeForm } from "@/app/employees/EmployeeForm";
import { SanitaryForm } from "@/app/employees/SanitaryForm";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { canSetRestrictedDocuments, splitEmployeeDocuments } from "@/lib/document-access";
import { assignableRoles, formatDateOnly } from "@/lib/employee-input";
import { listEmployeeDocuments, sanitaryByUser } from "@/lib/ops";
import { sanitaryLabel } from "@/lib/ops-rules";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { centsToEuros } from "@/lib/money";
import { canAssignRole, canManageEmployees, canSeeSalary } from "@/lib/permissions";
import { getEmployee, listAssignableLocations } from "@/lib/staff";
import { STORAGE_MISSING_MESSAGE, storageConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function EditEmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const { saved } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    if (!canManageEmployees(user.role)) redirect("/");
    const [employee, locations, sanitary, documents] = await Promise.all([
      getEmployee(user, id),
      listAssignableLocations(user),
      sanitaryByUser(user, [id]),
      listEmployeeDocuments(user, id),
    ]);
    if (!employee) notFound();
    const card = sanitaryLabel(sanitary.get(employee.id) ?? null, new Date());
    const grouped = splitEmployeeDocuments(documents);
    const storageReady = storageConfigured();
    const locationChoices = [
      ...locations,
      ...employee.locations.filter((location) => !locations.some((item) => item.id === location.id)),
    ];
    const roles = assignableRoles.filter((role) => role === employee.role || canAssignRole(user.role, role));
    return (
      <AppShell user={user} active="employees" crumb={employee.fullName}>
        <div className="eyebrow">ZAPOSLENICI</div>
        <h1 className="page-title">{employee.fullName}</h1>
        <p className="lead">
          <Link href="/employees">Natrag na popis</Link>
        </p>
        <p className={card.tone === "expired" ? "tag bad" : card.tone === "soon" ? "tag warn" : card.tone === "ok" ? "tag ready" : "tag"}>{card.text}</p>
        <SanitaryForm userId={employee.id} locationId={employee.locationId} expiresOn={formatDateOnly(sanitary.get(employee.id) ?? null)} />
        <EmployeeDocuments sanitary={grouped.sanitary} evidencija={grouped.evidencija} other={grouped.other} />
        {storageReady ? null : <div className="form-error">{STORAGE_MISSING_MESSAGE}</div>}
        <EmployeeDocumentForm
          userId={employee.id}
          locationId={employee.locationId}
          enabled={storageReady}
          canRestrict={canSetRestrictedDocuments(user.role)}
        />
        <EmployeeForm
          userId={employee.id}
          saved={saved === "1"}
          values={{
            fullName: employee.fullName,
            email: employee.email,
            phone: employee.phone,
            jobTitle: employee.jobTitle,
            oib: employee.oib,
            dateOfBirth: employee.dateOfBirth,
            locationId: employee.locationId,
            locationIds: employee.locationIds,
            role: employee.role,
            contractType: employee.contractType,
            startedOn: formatDateOnly(employee.startedOn),
            endedOn: formatDateOnly(employee.endedOn),
            salary: centsToEuros(employee.salaryCents),
            status: employee.status,
          }}
          locations={locationChoices}
          roles={roles}
          showSalary={canSeeSalary(user.role)}
        />
        <section className="history">
          <h2>Povijest zaposlenja</h2>
          {employee.events.length === 0 ? (
            <p className="empty-note">Još nema zabilježenih promjena.</p>
          ) : (
            <ul>
              {employee.events.map((event) => (
                <li key={event.id}>
                  <time dateTime={event.createdAt.toISOString()}>
                    {new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(event.createdAt)}
                  </time>
                  <span>{event.summary}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("employees/edit", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Uređivanje zaposlenika treba migraciju faze 2." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
