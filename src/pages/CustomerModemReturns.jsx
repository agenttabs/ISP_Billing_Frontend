import { useEffect, useState } from "react";
import {
  Alert, Button, Card, CardContent, Dialog, DialogActions, DialogContent,
  DialogContentText, DialogTitle, MenuItem, Stack, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography
} from "@mui/material";
import { inventory as API, inventoryError } from "../api/inventory";

const endpoint = "/inventory/modems/customer-returns";
const returnReasonLabels = { replacement: "Replacement", pullout: "Pull-out" };

export function CustomerModemAssignments({ onModemChange }) {
  const [account, setAccount] = useState("");
  const [installSerial, setInstallSerial] = useState("");
  const [returnSerial, setReturnSerial] = useState("");
  const [reason, setReason] = useState("replacement");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const submit = async (event, mode) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (mode === "install") {
        await API.post("/inventory/modems/install", { serial: installSerial.trim(), account: account.trim() });
        setInstallSerial("");
        setAccount("");
        setFeedback({ severity: "success", text: "Modem linked to the customer." });
      } else {
        await API.post(endpoint, { serial: returnSerial.trim(), reason });
        setReturnSerial("");
        setFeedback({ severity: "success", text: "Modem added to For Receive." });
      }
      onModemChange();
    } catch (error) {
      setFeedback({ severity: "error", text: inventoryError(error, "Could not update the modem.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack spacing={2}>
          {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
          <Stack component="form" onSubmit={event => submit(event, "install")} spacing={1.25}>
            <Typography component="h2" variant="h6">Link Installed Modem</Typography>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.25}>
              <TextField size="small" label="Released modem serial" value={installSerial}
                onChange={event => setInstallSerial(event.target.value)} required fullWidth />
              <TextField size="small" label="Billing account number or name" value={account}
                onChange={event => setAccount(event.target.value)} required fullWidth />
              <Button type="submit" variant="outlined" sx={{ flexShrink: 0 }}
                disabled={saving || !installSerial.trim() || !account.trim()}>Link Modem</Button>
            </Stack>
          </Stack>
          <Stack component="form" onSubmit={event => submit(event, "queue")} spacing={1.25}>
            <Typography component="h2" variant="h6">Queue Customer Return</Typography>
            <Stack direction={{ xs: "column", md: "row" }} spacing={1.25}>
              <TextField size="small" label="Installed modem serial" value={returnSerial}
                onChange={event => setReturnSerial(event.target.value)} required fullWidth />
              <TextField size="small" select label="Return reason" value={reason}
                onChange={event => setReason(event.target.value)} sx={{ minWidth: 150 }}>
                <MenuItem value="replacement">Replacement</MenuItem>
                <MenuItem value="pullout">Pull-out</MenuItem>
              </TextField>
              <Button type="submit" variant="outlined" sx={{ flexShrink: 0 }}
                disabled={saving || !returnSerial.trim()}>Add to For Receive</Button>
            </Stack>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function CustomerModemReturns() {
  const [rows, setRows] = useState([]);
  const [target, setTarget] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [dialogError, setDialogError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    API.get(endpoint, { params: { page }, signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setRows(Array.isArray(data) ? data : data?.rows ?? []);
      setHasNext(Boolean(data?.hasNext));
    }).catch(error => {
      if (!controller.signal.aborted) {
        setRows([]);
        setHasNext(false);
        setLoadError(inventoryError(error, "Could not load the modem return list."));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [page, revision]);

  const openReceive = (row, condition) => {
    setDialogError("");
    setTarget({ row, condition });
  };

  const receive = async () => {
    if (!target || saving) return;
    const { row, condition } = target;
    setSaving(true);
    setDialogError("");
    try {
      await API.post(endpoint + "/receive", {
        serial: row.serial, returnId: row.pendingCustomerReturn.id, condition
      });
      setRows(previous => previous.filter(item => item.pendingCustomerReturn.id !== row.pendingCustomerReturn.id));
      setTarget(null);
      setFeedback({
        severity: "success", text: condition === "working" ? "Modem returned to office stock." : "Modem received as defective."
      });
      if (hasNext) setRevision(previous => previous + 1);
      else if (page > 1 && rows.length === 1) setPage(previous => previous - 1);
    } catch (error) {
      setDialogError(inventoryError(error, "Could not receive the modem."));
      if (error.response?.status === 409) setRevision(previous => previous + 1);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
            <Typography component="h2" variant="h6">For Receive</Typography>
            <Button size="small" disabled={loading || saving} onClick={() => {
              setFeedback(null);
              setRevision(previous => previous + 1);
            }}>
              Refresh
            </Button>
          </Stack>
          {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
          {loadError && <Alert severity="error">{loadError}</Alert>}
          {loading && <Typography role="status">Loading customer returns…</Typography>}
          {!loading && !loadError && (rows.length > 0 ? (
            <TableContainer>
              <Table size="small" aria-label="Customer modems pending receipt">
                <TableHead>
                  <TableRow>
                    <TableCell>Serial Number</TableCell><TableCell>Model</TableCell>
                    <TableCell>Customer</TableCell><TableCell>Reason</TableCell><TableCell align="right">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(row => (
                    <TableRow key={row.pendingCustomerReturn.id}>
                      <TableCell>{row.serial}</TableCell>
                      <TableCell>{row.model}</TableCell>
                      <TableCell>{row.pendingCustomerReturn.customer}</TableCell>
                      <TableCell>{returnReasonLabels[row.pendingCustomerReturn.reason]}</TableCell>
                      <TableCell align="right">
                        <Stack direction="row" justifyContent="flex-end" gap={1} flexWrap="wrap">
                          <Button size="small" disabled={saving} onClick={() => openReceive(row, "working")}>
                            Receive
                          </Button>
                          <Button size="small" color="warning" disabled={saving}
                            onClick={() => openReceive(row, "defective")}>
                            Receive as Defective
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : <Typography color="text.secondary">
            {page === 1 ? "No customer modems awaiting receipt." : "No customer returns on this page."}
          </Typography>)}
          {(page > 1 || hasNext) && (
            <Stack direction="row" gap={1} alignItems="center" justifyContent="flex-end">
              <Button size="small" onClick={() => setPage(previous => previous - 1)}
                disabled={loading || saving || page === 1}>Previous</Button>
              <Typography variant="body2">Page {page}</Typography>
              <Button size="small" onClick={() => setPage(previous => previous + 1)}
                disabled={loading || saving || !hasNext}>Next</Button>
            </Stack>
          )}
        </Stack>
      </CardContent>
      <Dialog open={Boolean(target)} onClose={() => { if (!saving) setTarget(null); }}
        aria-labelledby="receive-customer-return-title" fullWidth maxWidth="xs">
        {target && (
          <>
            <DialogTitle id="receive-customer-return-title">
              {target.condition === "working" ? "Receive Returned Modem" : "Receive as Defective"}
            </DialogTitle>
            <DialogContent>
              <DialogContentText>
                Confirm that {target.row.serial} from {target.row.pendingCustomerReturn.customer} has arrived.
                {target.condition === "working"
                  ? " It will go into available office stock."
                  : " It will go into Defective Modems."}
              </DialogContentText>
              {dialogError && <Alert severity="error" sx={{ mt: 2 }}>{dialogError}</Alert>}
            </DialogContent>
            <DialogActions>
              <Button autoFocus onClick={() => setTarget(null)} disabled={saving}>Cancel</Button>
              <Button variant="contained" onClick={receive} disabled={saving}>Confirm Receipt</Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Card>
  );
}
