import { useMutation, useQueryClient } from "@tanstack/react-query";

import { toastManager } from "@/components/ui/toast";
import {
  createScheduleFn,
  deleteScheduleFn,
  renameScheduleFn,
  schedulesQuery,
  setSharingFn,
} from "@/features/schedule/api/schedules";
import { setActiveSchedule } from "@/features/schedule/components/use-active-schedule";

const failWith = (title: string) => () => {
  toastManager.add({
    description: "Check your connection and try again.",
    title,
    type: "error",
  });
};

/** Create, rename, delete and share, with the same refresh and error toast. */
export function useScheduleActions() {
  const queryClient = useQueryClient();

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: schedulesQuery().queryKey,
    });
  };

  const create = useMutation({
    mutationFn: async (data: {
      copyFrom?: string;
      name: string;
      termCode: string;
    }) => await createScheduleFn({ data }),
    onError: failWith("Couldn't create that schedule"),
    onSuccess: async (scheduleId, { termCode }) => {
      await refresh();
      setActiveSchedule(termCode, scheduleId);
    },
  });
  const rename = useMutation({
    mutationFn: async (data: { name: string; scheduleId: string }) => {
      await renameScheduleFn({ data });
    },
    onError: failWith("Couldn't rename that schedule"),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (data: { scheduleId: string }) => {
      await deleteScheduleFn({ data });
    },
    onError: failWith("Couldn't delete that schedule"),
    onSuccess: refresh,
  });
  const share = useMutation({
    mutationFn: async (data: { isShared: boolean; scheduleId: string }) =>
      await setSharingFn({ data }),
    onError: failWith("Couldn't change sharing"),
    onSuccess: refresh,
  });

  return { create, remove, rename, share };
}
