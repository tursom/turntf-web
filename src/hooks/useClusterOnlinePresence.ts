import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { listClusterNodes, listNodeLoggedInUsers } from "@/api/cluster";
import { useAuth } from "@/hooks/useAuth";
import { REFETCH_INTERVALS } from "@/utils/constants";
import { idToStr } from "@/utils/format";

export function useClusterOnlinePresence(enabled = true) {
  const { token } = useAuth();
  const active = Boolean(token && enabled);

  const nodesQuery = useQuery({
    queryKey: ["clusterNodes"],
    queryFn: () => listClusterNodes(token!),
    enabled: active,
    refetchInterval: REFETCH_INTERVALS.Cluster,
  });

  const nodes = nodesQuery.data ?? [];
  const loggedInQueries = useQueries({
    queries: nodes.map((node) => {
      const nodeId = idToStr(node.nodeId);
      return {
        queryKey: ["loggedInUsers", nodeId],
        queryFn: () => listNodeLoggedInUsers(token!, nodeId),
        enabled: active && !!nodeId,
        refetchInterval: REFETCH_INTERVALS.LoggedInUsers,
        retry: false,
      };
    }),
  });

  const onlineNodesByUser = useMemo(() => {
    const map = new Map<string, string[]>();
    nodes.forEach((node, idx) => {
      const query = loggedInQueries[idx];
      if (!query?.isSuccess || !query.data) return;
      const servingNodeId = idToStr(node.nodeId);
      for (const item of query.data) {
        const userKey = `${idToStr(item.nodeId)}:${idToStr(item.userId)}`;
        const list = map.get(userKey) ?? [];
        if (!list.includes(servingNodeId)) {
          list.push(servingNodeId);
        }
        map.set(userKey, list);
      }
    });
    return map;
  }, [nodes, loggedInQueries]);

  return {
    onlineNodesByUser,
    onlineUserCount: onlineNodesByUser.size,
    isLoading: nodesQuery.isLoading,
  };
}
