import { demand } from "../registration-payment/security.mjs";
const HEAD = ["paper_id", "status", "author_name", "author_email"];
const statuses = new Set([
  "submitted",
  "under review",
  "accepted",
  "rejected",
  "withdrawn",
  "desk rejected",
  "revision required",
  "conditionally accepted",
]);
const safe = (s, max) =>
  typeof s === "string" && s.length <= max && !/[\u0000-\u001f\u007f]/.test(s);
export function parsePaperCsv(csv) {
  demand(
    typeof csv === "string" && csv.length <= 65536 && !csv.includes("\0"),
    400,
    "invalid_csv",
  );
  csv = csv.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [],
    field = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
      continue;
    }
    if (c === "," || c === "\n" || c === "\r") {
      row.push(field);
      field = "";
      closed = false;
      if (c !== ",") {
        if (c === "\r" && csv[i + 1] === "\n") i++;
        rows.push(row);
        row = [];
      }
      continue;
    }
    demand(!closed, 400, "invalid_csv");
    if (c === '"') {
      demand(field === "", 400, "invalid_csv");
      quoted = true;
    } else field += c;
  }
  demand(!quoted, 400, "invalid_csv");
  if (field || row.length) rows.push([...row, field]);
  demand(
    rows.length >= 2 &&
      rows.length <= 41 &&
      rows[0].length === 4 &&
      HEAD.every((h, i) => rows[0][i] === h),
    400,
    "invalid_csv_header_or_size",
  );
  const seen = new Set(),
    paperStatuses = new Map();
  return rows.slice(1).map((r) => {
    demand(r.length === 4, 400, "invalid_csv_row");
    const [paperId, status, authorName, authorEmail] = r.map((x) => x.trim());
    demand(
      /^[A-Za-z0-9._-]{1,64}$/.test(paperId) &&
        safe(status, 50) &&
        statuses.has(status.toLowerCase()) &&
        safe(authorName, 128) &&
        authorName &&
        safe(authorEmail, 254) &&
        /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(authorEmail),
      400,
      "invalid_csv_row",
    );
    const k = paperId + "\0" + authorEmail.toLowerCase();
    demand(!seen.has(k), 400, "duplicate_csv_row");
    seen.add(k);
    const normalized = status.toLowerCase();
    demand(
      !paperStatuses.has(paperId) || paperStatuses.get(paperId) === normalized,
      400,
      "conflicting_paper_status",
    );
    paperStatuses.set(paperId, normalized);
    return {
      paperId,
      status: normalized,
      authorName,
      authorEmail: authorEmail.toLowerCase(),
    };
  });
}
