import { z } from "zod";
import type { FlowPreview, FlowSource } from "./service-operations-contract";

export const flowSources: Record<FlowSource, string> = {
  previous: "Culto anterior", worship: "Culto de adoración", prayer: "Reunión de oración", youth: "Reunión de jóvenes",
};

const previewSchema = z.object({
  source: z.string().min(1),
  sourceTitle: z.string().min(1), version: z.string().min(1),
  currentCount: z.number().int().nonnegative(), alreadyIncluded: z.boolean(),
  items: z.array(z.object({
    title: z.string(), type: z.string(), duration: z.number().nonnegative().nullable(), songId: z.string().nullable(),
  })),
});

export function checkedPreview(value: unknown, source: FlowSource): FlowPreview {
  const parsed = previewSchema.parse(value);
  if (parsed.source !== source) throw new Error("La vista previa no coincide.");
  return {
    ...parsed, source,
    items: parsed.items.map(item => ({ ...item, duration: item.duration ?? null, songId: item.songId ?? null })),
  };
}

export function operationStatus(error: unknown) {
  return error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
}
