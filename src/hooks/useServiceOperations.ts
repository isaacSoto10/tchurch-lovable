import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "@/hooks/useApi";
import { useAppAuth } from "@/hooks/useAppAuth";
import { useChurch } from "@/providers/ChurchProvider";
import type { ServiceOperations } from "@/lib/service-operations-contract";

export function useServiceOperations(serviceId?: string, enabled = true) {
  const { fetchApi } = useApi();
  const { selectedChurch } = useChurch();
  const { userId } = useAppAuth();
  const churchId = selectedChurch?.id;
  const active = enabled && Boolean(userId && churchId);
  const query = useQuery({
    // The account ID differs from the internal member ID returned by the API.
    queryKey: ["service-operations", churchId, userId, selectedChurch?.role, serviceId ?? null],
    enabled: active,
    gcTime: 0,
    retry: false,
    networkMode: "always",
    queryFn: async ({ signal }) => {
      const suffix = serviceId ? "?serviceId=" + encodeURIComponent(serviceId) : "";
      const result = await fetchApi<ServiceOperations>("/services/operations" + suffix, {
        signal, churchId, cache: "no-store",
      });
      if (result?.churchId !== churchId || !result.userId || result.role?.toUpperCase() !== selectedChurch?.role?.toUpperCase() ||
          !Array.isArray(result.accepted) || !Array.isArray(result.pending) || !Array.isArray(result.workloads) ||
          (serviceId && result.readiness && result.readiness.serviceId !== serviceId)) {
        throw new Error("No se pudo verificar la información del servicio.");
      }
      return result;
    },
  });
  const { refetch } = query;
  const refresh = useCallback(() => { if (active) void refetch(); }, [active, refetch]);
  return {
    data: active && !query.isError ? query.data : undefined,
    loading: active && query.isPending,
    failed: active && query.isError,
    refresh,
  };
}
