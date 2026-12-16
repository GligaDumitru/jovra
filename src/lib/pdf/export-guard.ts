import "server-only";

import { getSession } from "@/lib/auth/dal";
import { type ExportLogFormat, logSecurityEvent } from "@/lib/auth/security-log";
import {
  callerIp,
  consumeRateLimit,
  type RateLimitBucket,
  rateLimitResponse,
  type RateLimitResult,
  refundRateLimit,
} from "@/lib/rate-limit";

import { acquireExportLease, releaseExportLease } from "./export-lease";
import { releaseRenderSlot, type RenderSlot, takeRenderSlot } from "./render-slots";
import { RenderTimeoutError } from "./render-timeout";

// One order for every export request (spec 0006): same site check, budget,
// resume lookup, lease and a render slot (PDF only), then the render. Nothing expensive runs
// until everything before it passed, and every refusal after the charge
// gives the charge back. The three export routes only supply the lookup
// and the render.

type ExportCaller = {
  key: string;
  anon: boolean;
  bucket: RateLimitBucket;
};

// What a route's lookup step returns: the value its render needs, or a
// response that ends the export without a file. `refund` has no default,
// so every refusal has to choose (spec 0006, AC-14): a resume that does
// not exist keeps its charge (false), a template with no DOCX export gives
// it back (true).
export type Prepared<T> =
  { ok: true; value: T } | { ok: false; response: Response; refund: boolean };

// `same-origin` is the builder's own fetch; `none` is the user opening the
// link directly; a missing header is an old browser or a script, which has
// no victim cookies to ride and is still held to the budget. `same-site` is
// refused on purpose: a sibling subdomain is not this app. AC-1.
const ALLOWED_FETCH_SITES: ReadonlySet<string> = new Set(["same-origin", "none"]);

export function isCrossSiteRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site !== null && !ALLOWED_FETCH_SITES.has(site);
}

// One session read builds the key, the bucket and the log flag, following
// callerKey() (`user:<id>`, else `ip:<address>`) without reading again. AC-2.
async function exportCaller(format: ExportLogFormat): Promise<ExportCaller> {
  const session = await getSession();
  const userId = session?.user?.id;
  const key = userId ? `user:${userId}` : `ip:${await callerIp()}`;
  const anon = !userId;
  const bucket: RateLimitBucket =
    format === "docx" ? "export-docx" : anon ? "export-anon" : "export";
  return { key, anon, bucket };
}

function failed(format: ExportLogFormat, error: unknown): Response {
  if (error instanceof RenderTimeoutError) {
    logSecurityEvent({ event: "export_failed", reason: "timeout", format });
    return Response.json({ error: "timeout" }, { status: 504 });
  }
  logSecurityEvent({
    event: "export_failed",
    reason: "error",
    format,
    error: error instanceof Error ? error.name : "unknown",
  });
  return Response.json({ error: "export_failed" }, { status: 500 });
}

export async function runExport<T>(
  request: Request,
  format: ExportLogFormat,
  steps: {
    prepare: () => Promise<Prepared<T>>;
    produce: (value: T) => Promise<Response>;
  },
): Promise<Response> {
  // First, before any budget, database read or render: a refusal here
  // charges nothing.
  if (isCrossSiteRequest(request)) {
    logSecurityEvent({ event: "export_refused", reason: "cross_site", format });
    return Response.json({ error: "cross_site" }, { status: 403 });
  }

  // A session read or a charge that fails is a 500 like any other export
  // failure, logged and in the JSON the client maps. Nothing was charged
  // yet, so there is nothing to refund.
  const chargedAt = Date.now();
  let caller: ExportCaller;
  let limit: RateLimitResult;
  try {
    caller = await exportCaller(format);
    limit = await consumeRateLimit(caller.bucket, caller.key, chargedAt);
  } catch (error) {
    return failed(format, error);
  }
  if (!limit.allowed) {
    logSecurityEvent({
      event: "export_refused",
      reason: "rate_limited",
      format,
      anon: caller.anon,
    });
    return rateLimitResponse(limit);
  }

  // From here until the render starts, a way out gives the unit back: the
  // caller got no file, and the reason was not the render (AC-3). The one
  // exception is a resume that does not exist, which keeps its charge so
  // guessing ids is not free (AC-14).
  // At most once, so a refund that throws is not tried again in the catch.
  let refunded = false;
  const refund = async () => {
    if (!refunded) {
      refunded = true;
      await refundRateLimit(caller.bucket, caller.key, chargedAt);
    }
  };

  let leaseToken: string | null = null;
  let slot: RenderSlot | null = null;
  let value: T;
  try {
    const prepared = await steps.prepare();
    if (!prepared.ok) {
      if (prepared.refund) {
        await refund();
      }
      return prepared.response;
    }
    value = prepared.value;

    // DOCX starts no browser, so it takes no lease. AC-4.
    if (format !== "docx") {
      leaseToken = await acquireExportLease(caller.key);
      if (!leaseToken) {
        await refund();
        logSecurityEvent({
          event: "export_refused",
          reason: "already_running",
          format,
          anon: caller.anon,
        });
        return Response.json({ error: "already_running" }, { status: 409 });
      }

      // After the lease, so a caller with an export running gets 409 even
      // when the instance is busy. AC-15.
      slot = takeRenderSlot();
      if (!slot) {
        const token = leaseToken;
        leaseToken = null;
        await releaseExportLease(caller.key, token);
        await refund();
        logSecurityEvent({ event: "export_refused", reason: "busy", format, anon: caller.anon });
        return Response.json({ error: "busy" }, { status: 503 });
      }
    }
  } catch (error) {
    // Fails closed: a lookup or lease that could not be checked starts no
    // Chromium. A throw after the lease gives it back, so the caller is
    // not locked out for 60 seconds.
    if (leaseToken) {
      await releaseExportLease(caller.key, leaseToken);
    }
    await refund().catch(() => {});
    return failed(format, error);
  }

  // A render that fails or times out is not refunded: it used the server.
  // The renderer kills its browser before it returns or throws, so the
  // slot and then the lease are released only once that process is gone.
  // The slot goes first and synchronously, behind no await.
  try {
    return await steps.produce(value);
  } catch (error) {
    return failed(format, error);
  } finally {
    if (slot) {
      releaseRenderSlot(slot);
    }
    if (leaseToken) {
      await releaseExportLease(caller.key, leaseToken);
    }
  }
}
