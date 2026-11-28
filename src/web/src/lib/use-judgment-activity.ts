import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, useReviewer } from "@/team/api";

export function useJudgmentActivity(caseId: string | undefined, reference = false) {
  const user = useReviewer();
  const client = useQueryClient();

  useEffect(() => {
    if (!caseId || !user) return;
    const path = caseId.split("/").map(encodeURIComponent).join("/");
    let timer: number | undefined;
    let recorded = false;
    const onVisibility = () => {
      window.clearTimeout(timer);
      if (recorded || document.visibilityState !== "visible") return;
      timer = window.setTimeout(() => {
        recorded = true;
        void api.put(`/api/read/${path}`, { user, reference, visit_id: crypto.randomUUID() }).then(
          () => {
            void client.invalidateQueries({ queryKey: ["dashboard-activity"] });
            void client.invalidateQueries({ queryKey: ["judgment-users", path] });
            void client.invalidateQueries({ queryKey: ["ranked-rulings"] });
            if (reference)
              void client.invalidateQueries({ queryKey: ["reference-judgment-users"] });
          },
          () => {
            recorded = false;
          },
        );
      }, 5100);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [caseId, user, reference, client]);

  return () => {
    if (!caseId || !user || !reference) return;
    const path = caseId.split("/").map(encodeURIComponent).join("/");
    void api.put(`/api/read/${path}`, { user, reference, event: "edited" }).then(
      () => {
        void client.invalidateQueries({ queryKey: ["dashboard-activity"] });
        void client.invalidateQueries({ queryKey: ["reference-judgment-users"] });
      },
      () => {},
    );
  };
}
