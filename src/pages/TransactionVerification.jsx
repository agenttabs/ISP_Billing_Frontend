import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography
} from "@mui/material";
import PublishedWithChangesOutlinedIcon from "@mui/icons-material/PublishedWithChangesOutlined";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import ReplayOutlinedIcon from "@mui/icons-material/ReplayOutlined";
import CloseIcon from "@mui/icons-material/Close";
import API, { SOCKET_BASE_URL } from "../api/api";
import PageHeader from "../layout/PageHeader";

const normalizeReference = (value) =>
  String(value || "")
    .replace(/\s+/g, "")
    .trim()
    .toUpperCase();

const roundAmount = (value) => Math.round(Number(value || 0) * 100) / 100;

const normalizeAmount = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const normalized = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(normalized) ? roundAmount(normalized) : null;
};

const formatCurrency = (value) => {
  const amount = normalizeAmount(value);
  return amount !== null
    ? amount.toLocaleString("en-PH", {
        style: "currency",
        currency: "PHP"
      })
    : "PHP 0.00";
};

const formatOptionalCurrency = (value) => {
  const amount = normalizeAmount(value);
  return amount !== null ? formatCurrency(amount) : "N/A";
};

const buildSafeDateFromParts = (year, month, day, hours = 0, minutes = 0, seconds = 0) => {
  const date = new Date(year, month - 1, day, hours, minutes, seconds);
  return Number.isNaN(date.getTime()) ? null : date;
};

const parseDisplayDateTime = (value) => {
  if (!value) return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  const rawValue = String(value).trim();
  if (!rawValue) return null;

  const isoLikeMatch = rawValue.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (isoLikeMatch) {
    const [, year, month, day, hours = '0', minutes = '0', seconds = '0'] = isoLikeMatch;
    return buildSafeDateFromParts(
      Number(year),
      Number(month),
      Number(day),
      Number(hours),
      Number(minutes),
      Number(seconds)
    );
  }

  const slashMatch = rawValue.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i
  );
  if (slashMatch) {
    const [, month, day, year, rawHours = '0', minutes = '0', seconds = '0', meridiem = ''] = slashMatch;
    let hours = Number(rawHours);
    const normalizedMeridiem = String(meridiem || '').toUpperCase();

    if (normalizedMeridiem === 'PM' && hours < 12) {
      hours += 12;
    }
    if (normalizedMeridiem === 'AM' && hours === 12) {
      hours = 0;
    }

    return buildSafeDateFromParts(
      Number(year),
      Number(month),
      Number(day),
      hours,
      Number(minutes),
      Number(seconds)
    );
  }

  const parsed = new Date(rawValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDateTime = (value) => {
  const date = parseDisplayDateTime(value);
  if (!date) return "-";

  return date.toLocaleString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
};

const getReceiptImageSource = (value) => {
  const raw = String(value || "").trim().replace(/\\/g, "/");
  if (!raw) {
    return "";
  }

  if (raw.startsWith("data:") || raw.startsWith("blob:") || /^https?:\/\//i.test(raw)) {
    return raw;
  }

  if (raw.startsWith("/api/uploads/")) {
    return `${SOCKET_BASE_URL}${raw.replace(/^\/api/, "")}`;
  }

  if (raw.startsWith("/uploads/") || raw.startsWith("uploads/")) {
    const uploadPath = raw.startsWith("/") ? raw : `/${raw}`;
    return `${SOCKET_BASE_URL}${uploadPath}`;
  }

  return `data:image/jpeg;base64,${raw}`;
};

const resolveReceiptImagePreviewSource = async (value) => {
  const source = getReceiptImageSource(value);

  if (!source || !/^https?:\/\//i.test(source) || !source.includes("/uploads/")) {
    return source;
  }

  const response = await fetch(source, { mode: "cors" });
  if (!response.ok) {
    throw new Error(`Receipt image request failed with ${response.status}.`);
  }

  return URL.createObjectURL(await response.blob());
};

const extractReferencesFromText = (text) => {
  const matches = String(text || "").match(/\b\d{10,15}\b/g) || [];
  return [...new Set(matches.map(normalizeReference).filter(Boolean))];
};

const detectColumnAnchors = (items) => {
  const anchors = {
    debitX: null,
    creditX: null,
    balanceX: null
  };

  items.forEach((item) => {
    const text = String(item?.str || "").trim().toUpperCase();
    const x = item?.transform?.[4] || 0;

    if (text === "DEBIT") {
      anchors.debitX = x;
    } else if (text === "CREDIT") {
      anchors.creditX = x;
    } else if (text === "BALANCE") {
      anchors.balanceX = x;
    }
  });

  return anchors;
};

const findReferenceItem = (items, reference) => {
  const normalizedReference = normalizeReference(reference);
  return items.find(
    (item) => normalizeReference(item?.str || "") === normalizedReference
  );
};

const isAmountToken = (value) =>
  /^(?:\d{1,3}(?:,\d{3})*|\d+)\.\d{2}$/.test(String(value || "").trim());

const groupTextItemsIntoLines = (items) => {
  const lineMap = new Map();
  const yTolerance = 3;

  items.forEach((item) => {
    const text = String(item?.str || "").trim();
    if (!text) return;

    const y = Math.round(item?.transform?.[5] || 0);
    const x = item?.transform?.[4] || 0;
    const existingKey = [...lineMap.keys()].find(
      (lineY) => Math.abs(lineY - y) <= yTolerance
    );
    const targetKey = existingKey ?? y;

    if (!lineMap.has(targetKey)) {
      lineMap.set(targetKey, []);
    }

    lineMap.get(targetKey).push({ text, x });
  });

  return [...lineMap.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, values]) => {
      const sortedValues = values.sort((a, b) => a.x - b.x);

      return {
        text: sortedValues
          .map((value) => value.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
        values: sortedValues
      };
    })
    .filter((row) => row.text);
};

const pickAmountFromColumns = (row, anchors) => {
  const amountCells = row.values
    .filter((value) => isAmountToken(value.text))
    .map((value) => ({
      ...value,
      amount: normalizeAmount(value.text)
    }))
    .filter((value) => value.amount !== null);

  if (!amountCells.length) {
    return null;
  }

  const findNearestToAnchor = (anchorX) => {
    if (anchorX === null || anchorX === undefined) return null;

    return amountCells.reduce((closest, current) => {
      if (!closest) return current;

      return Math.abs(current.x - anchorX) < Math.abs(closest.x - anchorX)
        ? current
        : closest;
    }, null);
  };

  const creditCandidate = findNearestToAnchor(anchors.creditX);
  if (creditCandidate) {
    return creditCandidate.amount;
  }

  const debitCandidate = findNearestToAnchor(anchors.debitX);
  if (debitCandidate) {
    return debitCandidate.amount;
  }

  if (amountCells.length >= 2) {
    return amountCells[amountCells.length - 2].amount;
  }

  return amountCells[0].amount;
};

const extractPdfEntriesFromLines = (rows, anchors) => {
  const entries = [];

  rows.forEach((row) => {
    const referenceMatch = row.text.match(/\b\d{10,15}\b/);
    if (!referenceMatch) return;

    entries.push({
      line: row.text,
      reference: normalizeReference(referenceMatch[0]),
      amount: pickAmountFromColumns(row, anchors)
    });
  });

  return entries;
};

const extractAmountNearReference = (text, reference) => {
  const normalizedReference = normalizeReference(reference);
  if (!text || !normalizedReference) return null;

  const compactText = String(text).replace(/\s+/g, " ");
  const referenceIndex = compactText.indexOf(normalizedReference);

  if (referenceIndex === -1) return null;

  const searchWindow = compactText.slice(
    referenceIndex,
    Math.min(compactText.length, referenceIndex + 160)
  );
  const amounts = searchWindow.match(/(?:\d{1,3}(?:,\d{3})*|\d+)\.\d{2}/g) || [];
  const normalizedAmounts = amounts
    .map((value) => normalizeAmount(value))
    .filter((value) => value !== null);

  if (!normalizedAmounts.length) {
    return null;
  }

  return normalizedAmounts[0];
};

const extractAmountFromReferenceRow = (items, reference, anchors) => {
  const referenceItem = findReferenceItem(items, reference);

  if (!referenceItem) {
    return null;
  }

  const referenceY = referenceItem.transform?.[5] || 0;
  const yTolerance = 6;
  const sameRowAmounts = items
    .filter((item) => {
      const text = String(item?.str || "").trim();
      const y = item?.transform?.[5] || 0;
      return isAmountToken(text) && Math.abs(y - referenceY) <= yTolerance;
    })
    .map((item) => ({
      x: item.transform?.[4] || 0,
      amount: normalizeAmount(item.str)
    }))
    .filter((item) => item.amount !== null);

  if (!sameRowAmounts.length) {
    return null;
  }

  if (anchors.creditX !== null && anchors.creditX !== undefined) {
    const creditBandAmounts = sameRowAmounts.filter(
      (item) =>
        item.x >= anchors.creditX - 25 &&
        (anchors.balanceX === null || anchors.balanceX === undefined || item.x < anchors.balanceX - 5)
    );

    if (creditBandAmounts.length) {
      return creditBandAmounts.reduce((closest, current) => {
        if (!closest) return current;

        return Math.abs(current.x - anchors.creditX) < Math.abs(closest.x - anchors.creditX)
          ? current
          : closest;
      }, null).amount;
    }

    const nearestCreditAmount = sameRowAmounts.reduce((closest, current) => {
      if (!closest) return current;

      return Math.abs(current.x - anchors.creditX) < Math.abs(closest.x - anchors.creditX)
        ? current
        : closest;
    }, null);

    if (nearestCreditAmount) {
      return nearestCreditAmount.amount;
    }
  }

  return sameRowAmounts[0].amount;
};

const getRecordReferenceCandidates = (record) =>
  [
    record.VerificationReference,
    record.MatchReference,
    record.MOPRef,
    record.ReferenceNumber,
    record.TransactionCode,
    record.PaymentReceipt,
    record.Invoice
  ]
    .map(normalizeReference)
    .filter(Boolean);

const getDraftForMatch = (record, reference, comment = "") => ({
  method:
    String(record.VerificationMethod || record.PaymentMethod || record.MOP || "MANUAL")
      .trim()
      .toUpperCase(),
  source: "PDF",
  reference: normalizeReference(reference) || normalizeReference(record.MatchReference),
  comment: String(comment || "").trim()
});

const collectReferenceEntriesFromItems = (items, anchors) => {
  const references = items
    .map((item) => normalizeReference(item?.str || ""))
    .filter((value) => /^\d{10,15}$/.test(value));

  return [...new Set(references)].map((reference) => ({
    reference,
    amount: extractAmountFromReferenceRow(items, reference, anchors)
  }));
};

async function extractPdfReferences(file, password) {
  const pdfjs = await import("pdfjs-dist/legacy/webpack.mjs");
  const rawBytes = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(rawBytes),
    password: password || undefined
  });
  const pdf = await loadingTask.promise;

  let fullText = "";
  const entries = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => item.str).join(" ");
    const columnAnchors = detectColumnAnchors(content.items);
    const rows = groupTextItemsIntoLines(content.items);
    const lineEntries = extractPdfEntriesFromLines(rows, columnAnchors).map((entry) => ({
      ...entry,
      amount:
        entry.amount !== null
          ? entry.amount
          : extractAmountFromReferenceRow(content.items, entry.reference, columnAnchors)
            ?? extractAmountNearReference(pageText, entry.reference)
    }));
    const directEntries = collectReferenceEntriesFromItems(
      content.items,
      columnAnchors
    ).map((entry) => ({
      line: "",
      reference: entry.reference,
      amount: entry.amount
    }));

    fullText += `${pageText}\n`;
    entries.push(...lineEntries, ...directEntries);
  }

  return {
    pageCount: pdf.numPages,
    references: extractReferencesFromText(fullText),
    entries
  };
}

export default function TransactionVerification() {
  const uploadInputRef = useRef(null);
  const [records, setRecords] = useState([]);
  const [pendingDates, setPendingDates] = useState(null);
  const [loadedDate, setLoadedDate] = useState("");
  const [verifiedDrafts, setVerifiedDrafts] = useState({});
  const [pdfAnalysis, setPdfAnalysis] = useState({});
  const [loading, setLoading] = useState(false);
  const [processingPdf, setProcessingPdf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfPassword, setPdfPassword] = useState("");
  const [pdfSummary, setPdfSummary] = useState("");
  const [pdfReferences, setPdfReferences] = useState([]);
  const [receiptPreview, setReceiptPreview] = useState({
    open: false,
    src: ""
  });
  const [filterDate, setFilterDate] = useState(
    new Date().toISOString().split("T")[0]
  );

  const loadRecords = async (options = {}) => {
    try {
      setLoading(true);
      const nextFilterDate =
        options.filterDate !== undefined ? options.filterDate : filterDate;
      const params = { date: nextFilterDate };
      const { data } = await API.get("/transaction-verification", { params });
      setRecords(Array.isArray(data?.records) ? data.records : []);
      setPendingDates(Array.isArray(data?.pendingDates) ? data.pendingDates : null);
      setLoadedDate(data?.requestedDate || nextFilterDate);
      setVerifiedDrafts({});
      setPdfAnalysis({});
      setError("");
    } catch (err) {
      setError(err.response?.data?.error || "Failed to load pending transactions.");
    } finally {
      setLoading(false);
    }
  };

  const openPendingDate = (date) => {
    setFilterDate(date);
    loadRecords({ filterDate: date });
  };

  useEffect(() => {
    loadRecords();
  }, []);

  const selectedCount = useMemo(
    () => Object.keys(verifiedDrafts).length,
    [verifiedDrafts]
  );
  const allRecordsSelected = records.length > 0 && selectedCount === records.length;

  const matchedCount = useMemo(
    () =>
      Object.values(verifiedDrafts).filter((draft) => draft.source === "PDF")
        .length,
    [verifiedDrafts]
  );

  const handleSelectFile = (event) => {
    const file = event.target.files?.[0] || null;
    setPdfFile(file);
    setPdfSummary("");
    setPdfReferences([]);
    setPdfAnalysis({});
    setError("");
    setSuccess("");
  };

  const handleToggleRecords = (targetRecords, checked) => {
    setVerifiedDrafts((previous) => {
      const next = { ...previous };

      for (const record of targetRecords) {
        if (!checked) {
          delete next[record._id];
        } else if (!next[record._id]) {
          next[record._id] = {
            method: String(record.VerificationMethod || record.PaymentMethod || record.MOP || "MANUAL")
              .trim()
              .toUpperCase(),
            source: "MANUAL",
            reference:
              normalizeReference(record.VerificationReference) ||
              normalizeReference(record.MatchReference) ||
              normalizeReference(record.MOPRef),
            comment: pdfAnalysis[record._id]?.comment || ""
          };
        }
      }
      return next;
    });
  };

  const handleProcessPdf = async () => {
    if (!pdfFile) {
      setError("Please upload the GCash transaction history PDF first.");
      return;
    }

    try {
      setProcessingPdf(true);
      setError("");
      setSuccess("");

      const { references, pageCount, entries } = await extractPdfReferences(
        pdfFile,
        pdfPassword
      );
      const referenceSet = new Set(references);
      const entriesByReference = entries.reduce((map, entry) => {
        const existingEntry = map.get(entry.reference);

        if (!existingEntry || (existingEntry.amount === null && entry.amount !== null)) {
          map.set(entry.reference, entry);
        }

        return map;
      }, new Map());

      setPdfReferences(references);
      const nextAnalysis = {};
      setVerifiedDrafts((prev) => {
        const manualDrafts = Object.fromEntries(
          Object.entries(prev).filter(([, value]) => value.source !== "PDF")
        );

        const autoDrafts = {};

        records.forEach((record) => {
          const match = getRecordReferenceCandidates(record).find((candidate) =>
            referenceSet.has(candidate)
          );

          if (!match) {
            nextAnalysis[record._id] = {
              status: "no_match",
              reference: "",
              pdfAmount: null,
              comment: ""
            };
            return;
          }

          const pdfEntry = entriesByReference.get(match);
          const recordAmount = normalizeAmount(
            record.VerificationAmount ?? record.TotalAmount
          );
          const pdfAmount = normalizeAmount(pdfEntry?.amount);
          const amountMatches =
            recordAmount !== null &&
            pdfAmount !== null &&
            roundAmount(recordAmount) === roundAmount(pdfAmount);
          const comment =
            !amountMatches
              ? `Amount is not equal, the PDF is ${formatOptionalCurrency(pdfAmount)} | Print value: ${formatCurrency(recordAmount)}`
              : "";

          nextAnalysis[record._id] = {
            status: amountMatches ? "matched" : "amount_mismatch",
            reference: match,
            pdfAmount,
            comment
          };

          if (amountMatches) {
            autoDrafts[record._id] = getDraftForMatch(record, match, comment);
          }
        });

        return {
          ...manualDrafts,
          ...autoDrafts
        };
      });
      setPdfAnalysis(nextAnalysis);

      const newMatchCount = Object.values(nextAnalysis).filter(
        (value) => value.status === "matched"
      ).length;
      const mismatchCount = Object.values(nextAnalysis).filter(
        (value) => value.status === "amount_mismatch"
      ).length;

      setPdfSummary(
        `${pdfFile.name} processed successfully. ${references.length} reference number(s) found across ${pageCount} page(s); ${newMatchCount} transaction(s) matched and ${mismatchCount} amount mismatch(es) need review.`
      );
    } catch (err) {
      const errorName = err?.name || "";
      let message = err?.message || "Failed to read the transaction PDF.";

      if (errorName === "PasswordException") {
        message = "The PDF password is missing or incorrect.";
      }

      setPdfSummary("");
      setPdfReferences([]);
      setPdfAnalysis({});
      setError(message);
    } finally {
      setProcessingPdf(false);
    }
  };

  const handleProceed = async () => {
    const payload = Object.entries(verifiedDrafts).map(([id, draft]) => ({
      id,
      method: draft.method,
      reference: draft.reference,
      comment: draft.comment || pdfAnalysis[id]?.comment || ""
    }));

    if (!payload.length) {
      setError("Select or match at least one transaction before proceeding.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const { data } = await API.put("/transaction-verification/verify", {
        records: payload
      });

      await loadRecords({ filterDate });
      setPdfSummary("");
      setPdfReferences([]);
      setPdfAnalysis({});
      setPdfFile(null);
      setPdfPassword("");
      if (uploadInputRef.current) {
        uploadInputRef.current.value = "";
      }
      setSuccess(
        `${data?.modifiedCount || payload.length} transaction record(s) verified successfully.`
      );
    } catch (err) {
      setError(err.response?.data?.error || "Failed to verify the selected transactions.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenReceiptPreview = async (receiptImage) => {
    try {
      const previewSource = await resolveReceiptImagePreviewSource(receiptImage);
      setReceiptPreview({
        open: true,
        src: previewSource
      });
      setError("");
    } catch (err) {
      setError(err.message || "Unable to open the uploaded receipt image.");
    }
  };

  const handleCloseReceiptPreview = () => {
    setReceiptPreview((prev) => {
      if (prev.src && prev.src.startsWith("blob:")) {
        URL.revokeObjectURL(prev.src);
      }

      return {
        open: false,
        src: ""
      };
    });
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <PageHeader
        title="Transaction Verification"
        action={
          <Button
            variant="outlined"
            startIcon={<ReplayOutlinedIcon />}
            onClick={loadRecords}
            disabled={loading || processingPdf || saving}
          >
            Refresh
          </Button>
        }
      />

      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {success && <Alert severity="success">{success}</Alert>}

        <Stack spacing={2}>
          <Paper variant="outlined" component="section" aria-labelledby="verification-dates-title"
            sx={{ p: { xs: 1.75, sm: 2 }, borderRadius: 3 }}>
            <Stack spacing={1.5}>
              <Typography id="verification-dates-title" component="h2" variant="subtitle1" fontWeight={700}>
                Pending Non-Cash Transactions
              </Typography>
              <Stack
                component="form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (filterDate && !loading && !processingPdf && !saving) loadRecords({ filterDate });
                }}
                direction={{ xs: "column", sm: "row" }}
                spacing={1}
              >
                <TextField
                  label="Payment Date"
                  type="date"
                  size="small"
                  fullWidth
                  value={filterDate}
                  onChange={(event) => setFilterDate(event.target.value)}
                  InputLabelProps={{ shrink: true }}
                  sx={{ maxWidth: { sm: 260 } }}
                />
                <Button type="submit" variant="outlined" sx={{ flexShrink: 0 }}
                  disabled={loading || processingPdf || saving || !filterDate}>
                  Apply Filter
                </Button>
              </Stack>

              {pendingDates?.length > 0 && (
                <TableContainer sx={{ maxHeight: 192 }}>
                  <Table size="small" stickyHeader aria-label="Pending verification by payment date">
                    <TableHead>
                      <TableRow>
                        <TableCell>Payment Date</TableCell>
                        <TableCell align="right">Pending</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {pendingDates.map(({ date, count }) => (
                        <TableRow key={date} selected={loadedDate === date} hover>
                          <TableCell sx={{ py: 0.25 }}>
                            <Button
                              size="small"
                              sx={{ fontVariantNumeric: "tabular-nums" }}
                              aria-current={loadedDate === date ? "date" : undefined}
                              onClick={() => openPendingDate(date)}
                              disabled={loading || processingPdf || saving}
                            >
                              {date}
                            </Button>
                          </TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>{count}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
              {pendingDates?.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  No pending payment dates from September 2026 onward.
                </Typography>
              )}
            </Stack>
          </Paper>

          <Paper variant="outlined" component="section" aria-labelledby="verification-pdf-title"
            sx={{ p: { xs: 1.75, sm: 2 }, borderRadius: 3 }}>
            <Stack spacing={1.5}>
              <Box>
                <Typography id="verification-pdf-title" component="h2" variant="subtitle1" fontWeight={700}>
                  GCash PDF Checker
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Upload a GCash statement to match payments for the selected date.
                </Typography>
              </Box>

              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button
                  variant="outlined"
                  sx={{ flexShrink: 0 }}
                  startIcon={<UploadFileOutlinedIcon />}
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={processingPdf || saving}
                >
                  {pdfFile ? "Change PDF" : "Upload PDF"}
                </Button>
                <input ref={uploadInputRef} type="file" accept="application/pdf" hidden onChange={handleSelectFile} />
                <TextField
                  label="PDF Password"
                  type="password"
                  size="small"
                  fullWidth
                  value={pdfPassword}
                  onChange={(event) => setPdfPassword(event.target.value)}
                  sx={{ maxWidth: { sm: 300 } }}
                />
                <Button
                  variant="contained"
                  sx={{ flexShrink: 0 }}
                  startIcon={<PublishedWithChangesOutlinedIcon />}
                  onClick={handleProcessPdf}
                  disabled={!pdfFile || loading || processingPdf || saving}
                >
                  {processingPdf ? "Checking..." : "Check PDF"}
                </Button>
              </Stack>

              {pdfFile && (
                <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
                  <Chip label={pdfFile.name} size="small" variant="outlined" sx={{ maxWidth: "100%" }} />
                  {pdfReferences.length > 0 && (
                    <Chip label={`${pdfReferences.length} references found`} size="small" variant="outlined" />
                  )}
                </Stack>
              )}
              {pdfSummary && <Alert severity="info">{pdfSummary}</Alert>}
            </Stack>
          </Paper>
        </Stack>

        <Paper variant="outlined" component="section" aria-labelledby="verification-records-title"
          sx={{ borderRadius: 3, overflow: "hidden" }}>
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={1.5}
            justifyContent="space-between"
            alignItems={{ xs: "stretch", md: "center" }}
            sx={{ px: { xs: 1.75, sm: 2 }, py: 1.5, borderBottom: "1px solid #e2e8f0", bgcolor: "#f8fafc" }}
          >
            <Box>
              <Typography id="verification-records-title" component="h2" variant="subtitle1" fontWeight={700}>
                Pending Payment Records
              </Typography>
              <Typography variant="body2" color="text.secondary" role="status">
                {loading ? "Loading payments..." : loadedDate && `${records.length} pending for ${loadedDate}`}
              </Typography>
            </Box>
            <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center">
              <FormControlLabel
                sx={{ m: 0, whiteSpace: "nowrap" }}
                label="Select All"
                control={
                  <Checkbox
                    size="small"
                    checked={allRecordsSelected}
                    indeterminate={selectedCount > 0 && !allRecordsSelected}
                    disabled={!records.length || loading || processingPdf || saving}
                    onChange={(event) => handleToggleRecords(records, event.target.checked)}
                  />
                }
              />
              <Chip label={`${selectedCount} selected`} size="small" variant="outlined" />
              {matchedCount > 0 && <Chip label={`${matchedCount} PDF matched`} size="small" color="success" />}
              <Button
                variant="contained"
                startIcon={<TaskAltOutlinedIcon />}
                onClick={handleProceed}
                disabled={!selectedCount || loading || processingPdf || saving}
              >
                Proceed
              </Button>
            </Stack>
          </Stack>

          <Box sx={{ display: { xs: "grid", md: "none" }, gap: 1.25, p: 1.25 }}>
            {!records.length ? (
              <Typography sx={{ textAlign: "center", color: "#64748b", py: 2 }}>
                {loading ? "Loading records..." : "No pending non-cash transactions found."}
              </Typography>
            ) : (
              records.map((record) => {
                const draft = verifiedDrafts[record._id];
                const analysis = pdfAnalysis[record._id];
                const isSelected = Boolean(draft);
                const isPdfMatched = draft?.method === "PDF";
                const hasAmountMismatch = analysis?.status === "amount_mismatch";
                const rowComment = draft?.comment || analysis?.comment || record.VerificationComment || "";

                return (
                  <Paper
                    key={record._id}
                    sx={{
                      p: 1.5,
                      borderRadius: 3,
                      border: "1px solid #dbe4ee",
                      backgroundColor: isPdfMatched
                        ? "rgba(34, 197, 94, 0.10)"
                        : hasAmountMismatch
                          ? "rgba(249, 115, 22, 0.10)"
                          : isSelected
                            ? "rgba(59, 130, 246, 0.08)"
                            : "#fff"
                    }}
                  >
                    <Stack spacing={1}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 800, color: "#0f172a", wordBreak: "break-word" }}>
                            {record.ClientName || "-"}
                          </Typography>
                          <Typography sx={{ color: "#64748b", fontSize: "0.72rem", wordBreak: "break-word" }}>
                            {record.AccountName || record.AccountNumber || "-"}
                          </Typography>
                        </Box>
                        <Checkbox
                          checked={isSelected}
                          onChange={(event) => handleToggleRecords([record], event.target.checked)}
                        />
                      </Stack>
                      <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0.75 }}>
                        <Box>
                          <Typography sx={{ color: "#64748b", fontSize: "0.63rem", fontWeight: 800 }}>METHOD</Typography>
                          <Typography sx={{ fontWeight: 800 }}>{record.VerificationMethod || record.PaymentMethod || "-"}</Typography>
                        </Box>
                        <Box>
                          <Typography sx={{ color: "#64748b", fontSize: "0.63rem", fontWeight: 800 }}>AMOUNT</Typography>
                          <Typography sx={{ fontWeight: 800 }}>{formatCurrency(record.VerificationAmount ?? record.TotalAmount)}</Typography>
                        </Box>
                        <Box>
                          <Typography sx={{ color: "#64748b", fontSize: "0.63rem", fontWeight: 800 }}>REFERENCE</Typography>
                          <Typography sx={{ fontWeight: 800, wordBreak: "break-word" }}>{record.VerificationReference || record.MOPRef || record.MatchReference || "-"}</Typography>
                        </Box>
                        <Box>
                          <Typography sx={{ color: "#64748b", fontSize: "0.63rem", fontWeight: 800 }}>RECEIVER</Typography>
                          <Typography sx={{ fontWeight: 800 }}>{record.VerificationReceiverLast4 || record.ReceiverLast4 || record.GCashReceiverLast4 || "-"}</Typography>
                        </Box>
                      </Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        {record.ReceiptImage ? (
                          <Button
                            variant="text"
                            size="small"
                            onClick={() => handleOpenReceiptPreview(record.ReceiptImage)}
                            sx={{ textTransform: "none", fontWeight: 800, minWidth: 0, px: 0 }}
                          >
                            View Image
                          </Button>
                        ) : (
                          <Typography sx={{ color: "#64748b", fontSize: "0.72rem" }}>No image</Typography>
                        )}
                        {isPdfMatched ? (
                          <Chip size="small" color="success" label="Matched" />
                        ) : hasAmountMismatch ? (
                          <Chip size="small" color="warning" label="Mismatch" />
                        ) : isSelected ? (
                          <Chip size="small" color="info" label="Manual" />
                        ) : (
                          <Chip size="small" variant="outlined" label="Pending" />
                        )}
                      </Stack>
                      {rowComment ? (
                        <Typography sx={{ color: hasAmountMismatch ? "#c2410c" : "#475569", fontSize: "0.72rem", whiteSpace: "pre-wrap" }}>
                          {rowComment}
                        </Typography>
                      ) : null}
                    </Stack>
                  </Paper>
                );
              })
            )}
          </Box>

          <TableContainer sx={{ display: { xs: "none", md: "block" }, overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Verify</TableCell>
                <TableCell>Client</TableCell>
                <TableCell>Account</TableCell>
                <TableCell>Method</TableCell>
                <TableCell>Amount</TableCell>
                <TableCell>GCash Ref</TableCell>
                  <TableCell>Receiver Last 4</TableCell>
                  <TableCell>Transfer Date</TableCell>
                <TableCell>Uploaded Image</TableCell>
                <TableCell>Receipt No.</TableCell>
                <TableCell>Transaction Date</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Comment</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {!records.length ? (
                <TableRow>
                  <TableCell colSpan={13} align="center" sx={{ py: 4, color: "#64748b" }}>
                    {loading ? "Loading records..." : "No pending non-cash transactions found."}
                  </TableCell>
                </TableRow>
              ) : (
                records.map((record) => {
                  const draft = verifiedDrafts[record._id];
                  const analysis = pdfAnalysis[record._id];
                  const isSelected = Boolean(draft);
                  const isPdfMatched = draft?.method === "PDF";
                  const hasAmountMismatch = analysis?.status === "amount_mismatch";
                  const rowComment =
                    draft?.comment || analysis?.comment || record.VerificationComment || "";

                  return (
                    <TableRow
                      key={record._id}
                      sx={{
                        backgroundColor: isPdfMatched
                          ? "rgba(34, 197, 94, 0.10)"
                          : hasAmountMismatch
                            ? "rgba(249, 115, 22, 0.10)"
                          : isSelected
                              ? "rgba(59, 130, 246, 0.08)"
                            : "transparent",
                        transition: "background-color 0.2s ease"
                      }}
                    >
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={isSelected}
                          onChange={(event) => handleToggleRecords([record], event.target.checked)}
                        />
                      </TableCell>
                      <TableCell>{record.ClientName || "-"}</TableCell>
                      <TableCell>{record.AccountName || record.AccountNumber || "-"}</TableCell>
                      <TableCell>{record.VerificationMethod || record.PaymentMethod || "-"}</TableCell>
                      <TableCell>{formatCurrency(record.VerificationAmount ?? record.TotalAmount)}</TableCell>
                        <TableCell>{record.VerificationReference || record.MOPRef || record.MatchReference || "-"}</TableCell>
                        <TableCell>{record.VerificationReceiverLast4 || record.ReceiverLast4 || record.GCashReceiverLast4 || "-"}</TableCell>
                        <TableCell>{record.VerificationTransferDate || record.TransferDate || record.GCashTransferDate || "-"}</TableCell>
                      <TableCell>
                        {record.ReceiptImage ? (
                          <Button
                            variant="text"
                            size="small"
                            onClick={() => handleOpenReceiptPreview(record.ReceiptImage)}
                            sx={{ textTransform: "none", fontWeight: 700, minWidth: 0, px: 0 }}
                          >
                            View
                          </Button>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                      <TableCell>{record.PaymentReceipt || record.Invoice || "-"}</TableCell>
                      <TableCell>{formatDateTime(record.TransactionDate )}</TableCell>
                      <TableCell>
                        {isPdfMatched ? (
                          <Chip size="small" color="success" label="Matched in PDF" />
                        ) : hasAmountMismatch ? (
                          <Chip size="small" color="warning" label="Amount mismatch" />
                        ) : isSelected ? (
                          <Chip size="small" color="info" label="Manual verify" />
                        ) : (
                          <Chip size="small" variant="outlined" label="Pending" />
                        )}
                      </TableCell>
                      <TableCell sx={{ minWidth: 280, color: hasAmountMismatch ? "#c2410c" : "#475569" }}>
                        {rowComment || "-"}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          </TableContainer>
        </Paper>
      </Stack>

      <Dialog
        open={receiptPreview.open}
        onClose={handleCloseReceiptPreview}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            overflow: "hidden"
          }
        }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            backgroundColor: "#0f172a",
            color: "#fff",
            fontSize: "1rem",
            fontWeight: 700
          }}
        >
          Uploaded Receipt Image
          <IconButton onClick={handleCloseReceiptPreview} sx={{ color: "#fff" }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 2.5, backgroundColor: "#f8fafc" }}>
          {receiptPreview.src ? (
            <Box
              component="img"
              src={receiptPreview.src}
              alt="Uploaded receipt preview"
              sx={{
                width: "100%",
                maxHeight: "75vh",
                objectFit: "contain",
                borderRadius: 2,
                backgroundColor: "#fff",
                border: "1px solid #dbe4ee"
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
