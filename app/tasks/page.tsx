import { redirect } from "next/navigation";
import { taskStatusAction } from "@/app/tasks/actions";
import { AppShell } from "@/components/AppShell";
import { StatusCard } from "@/components/StatusCard";
import { getCurrentUser } from "@/lib/auth";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { listTasks, locationsFor, peopleForLocation } from "@/lib/ops";
import { canManageEmployees } from "@/lib/permissions";
import { TaskForm } from "./TaskForm";

export const dynamic = "force-dynamic";

const statusLabel = { OPEN: "Otvoren", DONE: "Obavljen", CANCELLED: "Otkazan" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  try {
    const user = await getCurrentUser();
    if (!user) redirect("/login");
    const manager = canManageEmployees(user.role);
    const [tasks, locations, people] = await Promise.all([
      listTasks(user),
      locationsFor(user),
      manager ? peopleForLocation(user) : Promise.resolve([]),
    ]);
    return (
      <AppShell user={user} active="tasks" crumb="Zadaci">
        <div className="eyebrow">ZADACI</div>
        <h1 className="page-title">{manager ? "Zadaci lokacija" : "Moji zadaci"}</h1>
        <p className="lead">Ovdje su zadaci koje netko dodijeli. HACCP dnevnik, temperature i check-liste smjene vode se u modulu HACCP.</p>
        {error ? <div className="form-error">{error}</div> : null}
        {manager ? <TaskForm locations={locations} people={people} /> : null}
        <div className="stack">
          {tasks.map((task) => (
            <article className="panel" key={task.id}>
              <strong>{task.title}</strong>
              <p>{task.details}</p>
              <span className="tag">{statusLabel[task.status]}{task.assignee ? ` · ${task.assignee.fullName}` : ""}{task.location ? ` · ${task.location.name}` : ""}</span>
              {task.status === "OPEN" ? (
                <form action={taskStatusAction}>
                  <input type="hidden" name="taskId" value={task.id} />
                  <button className="text-button" name="status" value="DONE" type="submit">Označi obavljenim</button>
                  {manager ? <button className="text-button" name="status" value="CANCELLED" type="submit">Otkaži</button> : null}
                </form>
              ) : null}
            </article>
          ))}
        </div>
      </AppShell>
    );
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("tasks", error);
      return <StatusCard eyebrow="BAZA PODATAKA" title="Baza nije dostupna." body="Zadaci trebaju migraciju faze 3." />;
    }
    if (isAuthSecretError(error)) {
      return <StatusCard eyebrow="KONFIGURACIJA" title="AUTH_SECRET nije ispravan." body="Provjerite tajnu na poslužitelju." />;
    }
    throw error;
  }
}
