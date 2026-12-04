import { relaySubmitSchema } from "@/features/extension/schemas";
import { submitRelayAnswer } from "@/features/extension/server/analysis-relay.service";
import { json, workerRoute } from "@/features/worker/server/worker-route";

export const dynamic = "force-dynamic";

export const maxDuration = 60;

export const POST = workerRoute(async (worker, body) => {
  const parsed = relaySubmitSchema.safeParse(body);

  return parsed.success ? json(await submitRelayAnswer(worker, parsed.data)) : json({ error: "INVALID_REQUEST" }, 400);
});
