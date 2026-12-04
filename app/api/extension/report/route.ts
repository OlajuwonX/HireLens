import { applicationRefSchema } from "@/features/extension/schemas";
import { buildImproveReport } from "@/features/extension/server/report.service";
import { json, workerRoute } from "@/features/worker/server/worker-route";

export const dynamic = "force-dynamic";

export const POST = workerRoute(async (worker, body) => {
  const parsed = applicationRefSchema.safeParse(body);

  return parsed.success ? json(await buildImproveReport(worker, parsed.data.applicationPublicId)) : json({ error: "INVALID_REQUEST" }, 400);
});
