import crypto from "crypto";

export const runtime = "nodejs";

type HotmartPayload = Record<string, any>;

function sha256(value?: string | null) {
  if (!value) return undefined;

  const normalized = String(value)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");

  if (!normalized) return undefined;

  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function onlyDigits(value?: string | null) {
  if (!value) return undefined;
  const digits = String(value).replace(/\D/g, "");
  return digits || undefined;
}

function pickFirst(...values: any[]) {
  return values.find((v) => v !== undefined && v !== null && v !== "");
}

function normalizeHotmartPayload(payload: HotmartPayload) {
  const eventType = pickFirst(
    payload?.event,
    payload?.event_type,
    payload?.type,
    payload?.data?.event
  );

  const data = payload?.data || payload;

  const transactionId = pickFirst(
    data?.purchase?.transaction,
    data?.purchase?.transaction_id,
    data?.transaction,
    data?.transaction_id,
    data?.id
  );

  const buyerEmail = pickFirst(
    data?.buyer?.email,
    data?.subscriber?.email,
    data?.user?.email,
    data?.email
  );

  const buyerPhoneRaw = pickFirst(
    data?.buyer?.phone,
    data?.buyer?.phone_number,
    data?.buyer?.checkout_phone,
    data?.phone
  );

  const buyerPhone = onlyDigits(buyerPhoneRaw);

  const buyerName = pickFirst(
    data?.buyer?.name,
    data?.subscriber?.name,
    data?.user?.name,
    data?.name
  );

  const productName = pickFirst(
    data?.product?.name,
    data?.product?.title,
    data?.offer?.name,
    "Decolagem ENEM 2026"
  );

  const valueRaw = pickFirst(
    data?.purchase?.price?.value,
    data?.purchase?.full_price?.value,
    data?.purchase?.approved_date?.value,
    data?.price?.value,
    data?.value,
    data?.amount
  );

  const value = Number(valueRaw || 0);

  const currency = pickFirst(
    data?.purchase?.price?.currency_code,
    data?.purchase?.full_price?.currency_code,
    data?.price?.currency_code,
    data?.currency,
    "BRL"
  );

  return {
    event_name: "Purchase",
    event_id: transactionId ? `hotmart_${transactionId}` : `hotmart_${Date.now()}`,
    transaction_id: transactionId,
    value,
    currency,
    product_name: productName,
    buyer_name: buyerName,
    email_sha256: sha256(buyerEmail),
    phone_sha256: sha256(buyerPhone),
    source: "hotmart",
    hotmart_event_type: eventType,
    event_source_url: "https://naveaprendizagem.com/decolagem",
    original_received_at: new Date().toISOString()
  };
}

export async function GET() {
  return Response.json({
    status: "online",
    service: "hotmart-webhook-nave",
    endpoint: "/api/hotmart"
  });
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();

    const normalizedEvent = normalizeHotmartPayload(payload);

    console.log("Hotmart webhook recebido:", {
      hotmart_event_type: normalizedEvent.hotmart_event_type,
      event_name: normalizedEvent.event_name,
      event_id: normalizedEvent.event_id,
      transaction_id: normalizedEvent.transaction_id,
      value: normalizedEvent.value,
      currency: normalizedEvent.currency,
      has_email_hash: Boolean(normalizedEvent.email_sha256),
      has_phone_hash: Boolean(normalizedEvent.phone_sha256)
    });

    const sgtmEndpoint =
      process.env.SGTM_ENDPOINT ||
      "https://api.decolagem.naveaprendizagem.com/compra-decolar-hotmart";

    const previewHeader = process.env.SGTM_PREVIEW_HEADER;

    const headers: Record<string, string> = {
      "Content-Type": "application/json"
    };

    if (previewHeader) {
      headers["X-Gtm-Server-Preview"] = previewHeader;
    }

    const sgtmResponse = await fetch(sgtmEndpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(normalizedEvent)
    });

    const sgtmText = await sgtmResponse.text();

    console.log("Resposta sGTM:", {
      status: sgtmResponse.status,
      ok: sgtmResponse.ok,
      body: sgtmText.slice(0, 300)
    });

    return Response.json({
      ok: true,
      received: true,
      sent_to_sgtm: sgtmResponse.ok,
      sgtm_status: sgtmResponse.status,
      event_id: normalizedEvent.event_id,
      transaction_id: normalizedEvent.transaction_id
    });
  } catch (error: any) {
    console.error("Erro no webhook Hotmart:", error);

    return Response.json(
      {
        ok: false,
        error: error?.message || "Erro desconhecido"
      },
      { status: 500 }
    );
  }
}
