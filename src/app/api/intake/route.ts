import {
  IntakeFailure,
  MAX_BODY_BYTES,
  MAX_DESCRIPTION_CHARS,
  getIntakeConfig,
  runIntake,
} from "@/lib/intake-service";

export const runtime = "nodejs";

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return jsonResponse(
      {
        error: {
          code: "INPUT_TOO_LARGE",
          message: `Keep the request body under ${MAX_BODY_BYTES.toLocaleString("en-US")} bytes.`,
        },
      },
      413,
    );
  }

  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return jsonResponse(
      { error: { code: "INVALID_REQUEST", message: "Read the request body and try again." } },
      400,
    );
  }
  if (new TextEncoder().encode(bodyText).byteLength > MAX_BODY_BYTES) {
    return jsonResponse(
      {
        error: {
          code: "INPUT_TOO_LARGE",
          message: `Keep the request body under ${MAX_BODY_BYTES.toLocaleString("en-US")} bytes.`,
        },
      },
      413,
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return jsonResponse(
      { error: { code: "INVALID_REQUEST", message: "Send a JSON request body." } },
      400,
    );
  }

  const description = (body as { description?: unknown })?.description;
  if (typeof description !== "string" || description.trim().length === 0) {
    return jsonResponse(
      {
        error: {
          code: "INVALID_REQUEST",
          message: "Add a plain-English workload description.",
        },
      },
      400,
    );
  }
  if (description.length > MAX_DESCRIPTION_CHARS) {
    return jsonResponse(
      {
        error: {
          code: "INPUT_TOO_LARGE",
          message: `Keep the description under ${MAX_DESCRIPTION_CHARS.toLocaleString("en-US")} characters.`,
        },
      },
      413,
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  try {
    const output = await runIntake(description, { ip });
    return jsonResponse({
      data: output,
      meta: { developmentMock: getIntakeConfig().devMock === true },
    }, 200);
  } catch (error) {
    if (error instanceof IntakeFailure) {
      return jsonResponse(
        { error: { code: error.code, message: error.message } },
        error.status,
        error.retryAfterSeconds
          ? { "Retry-After": String(error.retryAfterSeconds) }
          : undefined,
      );
    }
    return jsonResponse(
      {
        error: {
          code: "PROVIDER_ERROR",
          message: "The intake service failed. Use the manual editor below.",
        },
      },
      500,
    );
  }
}
