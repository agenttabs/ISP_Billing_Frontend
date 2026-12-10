import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent,
  DialogTitle, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography
} from "@mui/material";
import API from "../api/api";

const issueApi = "/inventory/supplies/issues";
const emptyStock = { items: [], technicians: [], history: [] };
const quantityFormat = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 3 });
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila"
});
const formatStock = (quantity, unit) => {
  const label = quantity === 1 ? unit : unit + (unit.endsWith("x") ? "es" : "s");
  return quantityFormat.format(quantity) + " " + label;
};
const fieldColumns = { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" };

export default function SupplyStockIssue() {
  const quantityInput = useRef(null);
  const pendingIssue = useRef(null);
  const [stock, setStock] = useState(emptyStock);
  const [itemCode, setItemCode] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [edit, setEdit] = useState(null);
  const [editError, setEditError] = useState("");
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    API.get(issueApi, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setStock(data);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("Could not load inventory for issuing.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const nextDeadline = Math.min(...stock.history.map((entry) => Date.parse(entry.editableUntil))
      .filter((deadline) => deadline > now));
    if (!Number.isFinite(nextDeadline)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, nextDeadline - Date.now()));
    return () => clearTimeout(timer);
  }, [stock.history, now]);

  const item = stock.items.find(({ code }) => code.toUpperCase() === itemCode.trim().toUpperCase());
  const technician = stock.technicians.find(({ id }) => id === technicianId);
  const technicianQuantity = item?.heldBy.find(({ id }) => id === technicianId)?.quantity ?? 0;
  const editExpired = edit && Date.parse(edit.entry.editableUntil) <= now;
  const amount = Number(quantity);
  const exceedsStock = item && amount > item.quantity;
  const canIssue = !loading && !loadError && !saving && item && technician && amount > 0 && !exceedsStock;

  const issue = async (event) => {
    event.preventDefault();
    if (!canIssue) return;

    const details = { code: item.code, technicianId, quantity: amount };
    const signature = JSON.stringify(details);
    if (pendingIssue.current?.signature !== signature) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const requestId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      pendingIssue.current = { signature, requestId };
    }
    setSaving(true);
    setFeedback(null);
    try {
      const { data } = await API.post(issueApi, { ...details, requestId: pendingIssue.current.requestId });
      pendingIssue.current = null;
      setQuantity("");
      setFeedback({ severity: "success", text: `Issued ${formatStock(amount, item.unit)} of ${item.name} to ${technician.name}. Office balance: ${formatStock(data.quantity, data.unit)}.` });
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setFeedback({ severity: "error", text: error.response?.data?.error || "Could not confirm the issue. Retry with the same details." });
      if (error.response?.status === 409) setRefresh((previous) => previous + 1);
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    if (saving || !edit || !edit.technicianId || Number(edit.quantity) <= 0) return;
    if (!(Date.now() < Date.parse(edit.entry.editableUntil))) {
      setNow(Date.now());
      return;
    }
    setSaving(true);
    setEditError("");
    setFeedback(null);
    try {
      await API.patch(issueApi + "/" + edit.entry.id, {
        code: edit.entry.code,
        revision: edit.entry.revision,
        technicianId: edit.technicianId,
        quantity: Number(edit.quantity)
      });
      setEdit(null);
      setFeedback({ severity: "success", text: "Stock issue updated." });
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setEditError(error.response?.data?.error || "Could not confirm the update. Check Recent Issues before editing again.");
      setRefresh((previous) => previous + 1);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (entry) => {
    if (!(Date.now() < Date.parse(entry.editableUntil))) {
      setNow(Date.now());
      return;
    }
    setEditError("");
    setEdit({ entry, technicianId: entry.technicianId, quantity: String(entry.quantity) });
  };

  return (
    <Stack spacing={2}>
      {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
      {loadError && <Alert severity="error" action={
        <Button color="inherit" onClick={() => setRefresh((previous) => previous + 1)}>Retry</Button>
      }>{loadError}</Alert>}
      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack component="form" onSubmit={issue} spacing={2}>
            <Typography component="h2" variant="h6">Issue to Technician</Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: fieldColumns, gap: 1.5 }}>
              <TextField select label="Supply item" size="small" required
                SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                disabled={loading || saving} value={item?.code || ""}
                onChange={(event) => setItemCode(event.target.value)}>
                <option value="">Select an item</option>
                {stock.items.map(({ code, name }) => <option key={code} value={code}>{name} ({code})</option>)}
              </TextField>
              <TextField label="Scan barcode or enter code" size="small" autoComplete="off"
                disabled={loading || saving} value={itemCode}
                onChange={(event) => setItemCode(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    quantityInput.current?.focus();
                  }
                }} />
              <TextField select label="Technician" size="small" required
                SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                disabled={loading || saving} value={technician?.id || ""}
                helperText={item && technician ? `With technician: ${formatStock(technicianQuantity, item.unit)}` : ""}
                onChange={(event) => setTechnicianId(event.target.value)}>
                <option value="">Select a technician</option>
                {stock.technicians.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </TextField>
              <TextField label="Quantity" size="small" type="number" required
                inputRef={quantityInput} disabled={loading || saving} value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                inputProps={{ min: item?.unit === "meter" ? 0.001 : 1, step: item?.unit === "meter" ? 0.001 : 1 }}
                error={Boolean(exceedsStock)}
                helperText={exceedsStock ? "Quantity exceeds office stock." : item ? `In office: ${formatStock(item.quantity, item.unit)}` : ""} />
            </Box>
            <Button type="submit" variant="contained" disabled={!canIssue}
              sx={{ alignSelf: { sm: "flex-start" } }}>
              {saving ? "Issuing…" : "Issue Stock"}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography component="h2" variant="h6" sx={{ mb: 1 }}>Recent Issues</Typography>
          {loading && <Typography role="status">Loading stock issues…</Typography>}
          {!loading && !loadError && (stock.history.length ? (
            <TableContainer>
              <Table size="small" aria-label="Recent stock issues" sx={{ minWidth: 620 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Item</TableCell>
                    <TableCell>Technician</TableCell>
                    <TableCell align="right">Quantity</TableCell>
                    <TableCell>Issued By</TableCell>
                    <TableCell>Issued (Philippine time)</TableCell>
                    <TableCell align="right">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {stock.history.map((entry) => (
                    <TableRow key={entry.code + ":" + entry.id}>
                      <TableCell>{entry.name}</TableCell>
                      <TableCell>{entry.technicianName}</TableCell>
                      <TableCell align="right">{formatStock(entry.quantity, entry.unit)}</TableCell>
                      <TableCell>{entry.issuedBy}</TableCell>
                      <TableCell>
                        {dateFormat.format(new Date(entry.issuedAt))}
                        {entry.editedAt && <Typography variant="caption" display="block" color="text.secondary">
                          Edited by {entry.editedBy} · {dateFormat.format(new Date(entry.editedAt))}
                        </Typography>}
                      </TableCell>
                      <TableCell align="right">
                        {Date.parse(entry.editableUntil) > now ? (
                          <Button size="small" disabled={saving} onClick={() => openEdit(entry)}>Edit</Button>
                        ) : (
                          <Typography variant="caption" color="text.secondary"
                            title="Edits close 24 hours after the original issue.">Locked</Typography>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : <Typography color="text.secondary">No stock issued yet.</Typography>)}
        </CardContent>
      </Card>
      <Dialog open={Boolean(edit)} onClose={() => { if (!saving) setEdit(null); }}
        fullWidth maxWidth="xs" aria-labelledby="edit-stock-issue-title">
        {edit && (
          <Stack component="form" onSubmit={saveEdit}>
            <DialogTitle id="edit-stock-issue-title">Edit Stock Issue</DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <Typography>{edit.entry.name} ({edit.entry.code})</Typography>
                {editExpired ? (
                  <Alert severity="info">This issue is locked. The 24-hour edit window has ended.</Alert>
                ) : editError && <Alert severity="error">{editError}</Alert>}
                <TextField select label="Technician" size="small" required
                  SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                  disabled={saving} value={edit.technicianId}
                  onChange={(event) => setEdit({ ...edit, technicianId: event.target.value })}>
                  {!stock.technicians.some(({ id }) => id === edit.entry.technicianId) && (
                    <option value={edit.entry.technicianId}>{edit.entry.technicianName}</option>
                  )}
                  {stock.technicians.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </TextField>
                <TextField label="Issued quantity" size="small" type="number" required
                  disabled={saving} value={edit.quantity}
                  onChange={(event) => setEdit({ ...edit, quantity: event.target.value })}
                  inputProps={{
                    min: edit.entry.unit === "meter" ? 0.001 : 1,
                    step: edit.entry.unit === "meter" ? 0.001 : 1
                  }} />
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button disabled={saving} onClick={() => setEdit(null)}>Cancel</Button>
              <Button type="submit" variant="contained" disabled={saving || editExpired || Number(edit.quantity) <= 0 ||
                (edit.technicianId === edit.entry.technicianId && Number(edit.quantity) === edit.entry.quantity)}>
                {saving ? "Saving…" : "Save Changes"}
              </Button>
            </DialogActions>
          </Stack>
        )}
      </Dialog>
    </Stack>
  );
}
