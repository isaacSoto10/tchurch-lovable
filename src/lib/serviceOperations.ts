import { getAssignmentRoleLabel } from "./serviceAssignments";
import { formatServiceDate, formatServiceTime, parseServiceDate } from "./serviceDates";
import type { Preparation, ServiceOperations, ServiceWorkload, Shift } from "./service-operations-contract";

export const preparationChanges: Record<Preparation["changes"][number], string> = {
  time: "Horario",
  program: "Programa",
  team: "Equipo",
  materials: "Materiales",
};

type Action = { title: string; detail: string; to: string; urgent?: boolean };

export function shiftLabel(shift: Shift) {
  const positions = [...new Set(shift.positions)].map(getAssignmentRoleLabel).join(", ");
  const day = formatServiceDate(shift.date, "es-US", { weekday: "short", month: "short", day: "numeric" });
  const time = parseServiceDate(shift.date);
  return [day, time && (time.getHours() || time.getMinutes()) ? formatServiceTime(shift.date) : "", positions]
    .filter(Boolean).join(" · ");
}

export function upcomingShifts(shifts: Shift[], now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return shifts.map(shift => ({ shift, time: parseServiceDate(shift.date)?.getTime() }))
    .filter(({ shift, time }) => !shift.cancelled && time != null && time >= start)
    .sort((a, b) => a.time! - b.time!).map(row => row.shift);
}

export function todayActions(data: ServiceOperations, now = new Date()): Action[] {
  const actions: Action[] = [];
  const pending = upcomingShifts(data.pending, now);
  const accepted = upcomingShifts(data.accepted, now);
  const prep = data.canPlan ? data.readiness : null;
  if (prep) {
    const path = "/app/services/" + encodeURIComponent(prep.serviceId);
    if (prep.missingPositions.length || prep.pendingPositions.length) {
      const missing = prep.missingPositions.length;
      const waiting = prep.pendingPositions.length;
      const title = [
        missing ? (missing === 1 ? "1 puesto sin cubrir" : missing + " puestos sin cubrir") : "",
        waiting ? (waiting === 1 ? "1 respuesta pendiente" : waiting + " respuestas pendientes") : "",
      ].filter(Boolean).join(" · ");
      actions.push({ title, detail: prep.title, to: path + "?tab=team", urgent: true });
    }
    const changes = prep.changes.map(key => preparationChanges[key]).join(", ");
    const problems = [
      !prep.itemCount ? "Sin programa" : "",
      prep.missingMaterials.length ? "Faltan materiales" : "",
      changes ? "Cambios en " + changes.toLowerCase() : "",
    ].filter(Boolean);
    actions.push({
      title: prep.reviewedAt && !problems.length ? "Ver preparación" : "Revisar preparación",
      detail: [prep.title, ...problems].join(" · "),
      to: path + "?tab=review", urgent: problems.length > 0,
    });
  }
  if (data.role === "ADMIN" && data.pendingApprovals && data.pendingApprovals > 0) {
    actions.push({
      title: data.pendingApprovals === 1 ? "1 solicitud de ingreso" : data.pendingApprovals + " solicitudes de ingreso",
      detail: "Revisar quién pide unirse a la iglesia",
      to: "/app/users?filter=pending", urgent: true,
    });
  }
  if (pending.length) {
    actions.push({
      title: pending.length === 1 ? "Confirma tu turno" : "Responde a " + pending.length + " servicios",
      detail: [pending[0].title, shiftLabel(pending[0])].join(" · "),
      to: "/app/my-assignments", urgent: true,
    });
  }
  if (accepted.length) {
    actions.push({
      title: "Tu próximo servicio",
      detail: [accepted[0].title, shiftLabel(accepted[0])].join(" · "),
      to: "/app/services/" + encodeURIComponent(accepted[0].serviceId) + "?tab=flow",
    });
  }
  if (!actions.length) {
    actions.push(data.canPlan
      ? { title: "Organizar servicios", detail: "No hay reuniones próximas para revisar.", to: "/app/services" }
      : { title: "Mis asignaciones", detail: "No tienes turnos próximos.", to: "/app/my-assignments" });
  }
  return actions;
}

export function volunteerLoad(workloads: ServiceWorkload[], userId: string) {
  const row = workloads.find(entry => entry.userId === userId);
  // The endpoint returns one row per person with accepted services. Do not count roles.
  const count = row?.acceptedServices ?? 0;
  const streak = row?.consecutiveSundays ?? 0;
  return {
    count: count === 1 ? "1 servicio aceptado" : count + " servicios aceptados",
    streak: streak === 1 ? "1 domingo" : streak + " domingos consecutivos",
    warning: streak >= 4,
  };
}
