#!/usr/bin/env bash
# Probe a Mistral Document AI (OCR) endpoint on Azure AI Foundry.
#
# Finds out three things before we write a provider for it:
#   1. which auth header the endpoint accepts (api-key or Authorization: Bearer)
#   2. whether a plain OCR request works
#   3. whether it accepts a document annotation (JSON schema) request, and what it returns
#
# Usage (FAKE test images only, never real patient data):
#   export MISTRAL_OCR_ENDPOINT='https://<resource>.services.ai.azure.com/providers/mistral/azure/ocr'
#   export MISTRAL_OCR_API_KEY='<key>'          # stays in your shell; it is never printed
#   export MISTRAL_OCR_MODEL='mistral-document-ai-2505'   # optional; use the name of your deployment
#   ./scripts/probe-mistral-ocr.sh path/to/fake-page.jpg
#
# The request shape below is a best guess from Mistral's public API and is not verified for Azure.
# The output tells us what to change.
set -euo pipefail

IMAGE="${1:-}"
ENDPOINT="${MISTRAL_OCR_ENDPOINT:-}"
KEY="${MISTRAL_OCR_API_KEY:-}"
MODEL="${MISTRAL_OCR_MODEL:-mistral-document-ai-2505}"

die() { echo "error: $*" >&2; exit 1; }

[ -n "$IMAGE" ] && [ -f "$IMAGE" ] || die "usage: $0 path/to/fake-page.(jpg|png)"
[ -n "$ENDPOINT" ] || die "set MISTRAL_OCR_ENDPOINT"
[ -n "$KEY" ] || die "set MISTRAL_OCR_API_KEY (export it in your shell; do not paste it anywhere)"
case "$ENDPOINT" in
  https://*|http://localhost:*|http://127.0.0.1:*) ;;
  *) die "MISTRAL_OCR_ENDPOINT must start with https://" ;;
esac
command -v node >/dev/null || die "node is required"
command -v curl >/dev/null || die "curl is required"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Build the two request bodies. The image is sent as a data URI; nothing else leaves this machine.
IMAGE="$IMAGE" MODEL="$MODEL" WORK="$WORK" node -e '
const fs = require("fs");
const { IMAGE, MODEL, WORK } = process.env;
const ext = IMAGE.toLowerCase().endsWith(".png") ? "png" : "jpeg";
const uri = `data:image/${ext};base64,${fs.readFileSync(IMAGE).toString("base64")}`;
const document = { type: "image_url", image_url: uri };
fs.writeFileSync(`${WORK}/plain.json`, JSON.stringify({ model: MODEL, document }));
const schema = {
  type: "object",
  properties: {
    patient_name: { type: "string" },
    medications: { type: "array", items: { type: "string" } },
  },
  required: ["patient_name", "medications"],
  additionalProperties: false,
};
fs.writeFileSync(`${WORK}/annotated.json`, JSON.stringify({
  model: MODEL,
  document,
  document_annotation_format: { type: "json_schema", json_schema: { name: "probe", schema, strict: true } },
}));
'

# Send a request. The key goes to curl through stdin (-K -), so it never appears in the process list.
# $1 = auth style (api-key | bearer), $2 = body file. Prints "<http status>" and saves the reply.
call() {
  local style="$1" body="$2" header
  if [ "$style" = "api-key" ]; then header="api-key: $KEY"; else header="Authorization: Bearer $KEY"; fi
  printf 'header = "%s"\n' "$header" | curl -sS -K - -o "$WORK/reply.txt" -w '%{http_code}' \
    -X POST "$ENDPOINT" -H 'content-type: application/json' --data-binary "@$body" --max-time 120 || echo "000"
}

show() { # first 1200 characters of the reply, with the key masked if it is echoed back
  head -c 1200 "$WORK/reply.txt" | sed "s/${KEY//\//\\/}/<key>/g"
  echo
}

echo "endpoint host: $(node -e 'console.log(new URL(process.argv[1]).host)' "$ENDPOINT")"
echo "model:         $MODEL"
echo

AUTH=""
for style in api-key bearer; do
  status="$(call "$style" "$WORK/plain.json")"
  echo "plain OCR with auth=$style -> HTTP $status"
  if [ "$status" = "200" ]; then AUTH="$style"; show; break; fi
  show
done
[ -n "$AUTH" ] || die "neither auth style returned 200 for a plain OCR request; paste the output above (key already masked)"

echo
status="$(call "$AUTH" "$WORK/annotated.json")"
echo "document annotation (JSON schema) with auth=$AUTH -> HTTP $status"
show
echo
echo "Done. Working auth style: $AUTH. Paste everything above back to the assistant (the key is masked)."
