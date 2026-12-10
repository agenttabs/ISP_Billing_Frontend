import { useEffect, useRef, useState } from "react";
import {
  Alert, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent,
  DialogContentText, DialogTitle, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Typography
} from "@mui/material";
import API from "../api/api";
import { useAuth } from "../context/auth.context";
import AvailableModemsDialog from "./AvailableModemsDialog";

const releaseApi = "/inventory/modems/release";
const releaseLimit = 50;
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila"
});

export default function ModemRelease({ active, brokenOnly = false }) {
  const { user } = useAuth();
  const isAdmin = String(user?.type || user?.role || "").trim().toUpperCase() === "ADMIN";
  const scanInput = useRef(null);
  const pendingRelease = useRef(null);
  const [data, setData] = useState({ technicians: [], history: [] });
  const [technicianId, setTechnicianId] = useState("");
  const [serial, setSerial] = useState("");
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [scanError, setScanError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [releaseAction, setReleaseAction] = useState(null);
  const [updatingRelease, setUpdatingRelease] = useState(false);
  const [releaseActionError, setReleaseActionError] = useState("");
  const actionType = releaseAction?.type;
  const actionLabel = { broken: "Mark as Defective", fixed: "Mark as Fixed", delete: "Delete Release", dispose: "Dispose" }[actionType];

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    API.get(releaseApi, {
      signal: controller.signal, params: brokenOnly ? { status: "broken" } : undefined
    }).then(({ data }) => {
      if (!controller.signal.aborted) setData(data);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("Could not load modem releases.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [active, brokenOnly, refresh]);

  const addSerial = (event) => {
    event.preventDefault();
    const code = serial.trim();
    if (saving || !code) return;
    if (!/^[ -~]{1,128}$/.test(code) || !/[A-Za-z0-9]/.test(code)) {
      setScanError("Enter a valid modem serial number.");
    } else if (queue.some((entry) => entry.serial.toUpperCase() === code.toUpperCase())) {
      setScanError("That serial number is already in the list.");
    } else if (queue.length >= releaseLimit) {
      setScanError("Release up to 50 modems at a time.");
    } else {
      setQueue((previous) => [...previous, { serial: code }]);
      setSerial("");
      setScanError("");
    }
    scanInput.current?.focus();
  };

  const technician = data.technicians.find(({ id }) => id === technicianId);
  const canRelease = !loading && !loadError && !saving && technician && queue.length > 0 && !serial.trim();

  const release = async () => {
    if (!canRelease) return;
    const details = { technicianId, serials: queue.map((entry) => entry.serial) };
    const signature = JSON.stringify(details);
    if (pendingRelease.current?.signature !== signature) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const requestId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      pendingRelease.current = { signature, requestId };
    }
    setSaving(true);
    setFeedback(null);
    try {
      const { data: result } = await API.post(releaseApi, { ...details, requestId: pendingRelease.current.requestId });
      pendingRelease.current = null;
      const rejected = result.results.filter((entry) => !entry.released);
      const released = result.results.length - rejected.length;
      setQueue(rejected);
      setFeedback({
        severity: rejected.length ? "warning" : "success",
        text: released
          ? `${released} ${released === 1 ? "modem" : "modems"} released to ${technician.name}.`
          : "Review the serial numbers in the list."
      });
      if (released) setRefresh((previous) => previous + 1);
    } catch (error) {
      setFeedback({
        severity: "error",
        text: error.response?.data?.error || "Could not confirm the release. Retry with the same technician and serial numbers."
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmReleaseAction = async () => {
    if (!isAdmin || updatingRelease || !releaseAction) return;
    const { serial, releasedAt, brokenAt } = releaseAction.entry;
    setUpdatingRelease(true);
    setReleaseActionError("");
    try {
      if (actionType === "dispose") {
        await API.delete(`${releaseApi}/broken`, { params: { serial, brokenAt } });
      } else if (actionType === "delete") {
        await API.delete(releaseApi, { params: { serial, releasedAt } });
      } else {
        await API.patch(`${releaseApi}/broken`, { serial, releasedAt, brokenAt });
      }
      setReleaseAction(null);
      setFeedback({
        severity: "success",
        text: {
          broken: `${serial} recorded as returned to the office and marked defective.`,
          fixed: `${serial} marked as fixed and available for release.`,
          delete: `${serial} returned to office stock.`,
          dispose: `${serial} removed from inventory.`
        }[actionType]
      });
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setReleaseActionError(error.response?.data?.error || "Could not update the modem release.");
      if (error.response?.status === 409) setRefresh((previous) => previous + 1);
    } finally {
      setUpdatingRelease(false);
    }
  };

  const openReleaseAction = (type, entry) => {
    setReleaseActionError("");
    setReleaseAction({ type, entry });
  };

  return (
    <>
      {!brokenOnly && <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack spacing={2}>
            <Typography component="h2" variant="h6">Release Modems to Technician</Typography>
            {loadError && <Alert severity="error" action={
              <Button color="inherit" onClick={() => setRefresh((previous) => previous + 1)}>Retry</Button>
            }>{loadError}</Alert>}
            {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField select label="Technician" size="small" fullWidth
                SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                disabled={loading || saving} value={technician?.id || ""}
                onChange={(event) => setTechnicianId(event.target.value)}>
                <option value="">Select a technician</option>
                {data.technicians.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </TextField>
              <Stack component="form" onSubmit={addSerial} direction={{ xs: "column", sm: "row" }}
                spacing={1} sx={{ width: "100%", minWidth: 0 }}>
                <TextField label="Scan or enter modem serial" size="small" fullWidth autoComplete="off"
                  inputRef={scanInput} value={serial} disabled={saving}
                  error={Boolean(scanError)} helperText={scanError}
                  onChange={(event) => {
                    setSerial(event.target.value);
                    setScanError("");
                  }} />
                <Button type="submit" variant="outlined" disabled={saving || !serial.trim()}
                  sx={{ alignSelf: { sm: "flex-start" }, whiteSpace: "nowrap" }}>Add</Button>
              </Stack>
            </Stack>
            <Button variant="outlined" disabled={saving || queue.length >= releaseLimit}
              sx={{ alignSelf: { sm: "flex-start" } }} onClick={() => setChoosing(true)}>
              Choose Available Modems
            </Button>
            {queue.length > 0 && (
              <Stack direction="row" flexWrap="wrap" gap={1} aria-label="Modems to release">
                {queue.map((entry) => (
                  <Chip key={entry.serial} label={entry.error ? `${entry.serial} · ${entry.error}` : entry.serial}
                    color={entry.error ? "warning" : "default"}
                    onDelete={saving ? undefined : () => setQueue((previous) => previous.filter(({ serial }) => serial !== entry.serial))}
                    sx={{ maxWidth: "100%", height: "auto", minHeight: 32, "& .MuiChip-label": { whiteSpace: "normal" } }} />
                ))}
              </Stack>
            )}
            <Button variant="contained" onClick={release} disabled={!canRelease}
              sx={{ alignSelf: { sm: "flex-start" } }}>
              {saving ? "Releasing…" : queue.length
                ? `Release ${queue.length} ${queue.length === 1 ? "Modem" : "Modems"}`
                : "Release Modems"}
            </Button>
          </Stack>
        </CardContent>
      </Card>}
      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography component="h2" variant="h6">{brokenOnly ? "Defective Modems" : "Recent Modem Releases"}</Typography>
          {brokenOnly && loadError && <Alert severity="error" action={
            <Button color="inherit" onClick={() => setRefresh((previous) => previous + 1)}>Retry</Button>
          }>{loadError}</Alert>}
          {brokenOnly && feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
          {loading && <Typography role="status">{brokenOnly ? "Loading defective modems…" : "Loading modem releases…"}</Typography>}
          {!loading && !loadError && (data.history.length ? (
            <TableContainer>
              <Table size="small" aria-label={brokenOnly ? "Defective modems" : "Recent modem releases"} sx={{ minWidth: 510 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Serial Number</TableCell><TableCell>Model</TableCell>
                    <TableCell>{brokenOnly ? "Returned From" : "Technician"}</TableCell>
                    <TableCell>Released By</TableCell>
                    <TableCell>Released (Philippine time)</TableCell>
                    {brokenOnly && <TableCell>Returned (Philippine time)</TableCell>}
                    <TableCell>Status</TableCell>
                    {isAdmin && <TableCell align="right">Action</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.history.map((entry) => (
                    <TableRow key={entry.serial}>
                      <TableCell>{entry.serial}</TableCell><TableCell>{entry.model}</TableCell>
                      <TableCell>{entry.technicianName}</TableCell><TableCell>{entry.releasedBy}</TableCell>
                      <TableCell>{dateFormat.format(new Date(entry.releasedAt))}</TableCell>
                      {brokenOnly && <TableCell>{entry.brokenAt && dateFormat.format(new Date(entry.brokenAt))}</TableCell>}
                      <TableCell>
                        {entry.brokenAt ? <Chip size="small" color="error" label="Defective · In Office" /> : "Released"}
                      </TableCell>
                      {isAdmin && (
                        <TableCell align="right">
                          {entry.brokenAt ? (
                            <Stack direction="row" justifyContent="flex-end" flexWrap="wrap">
                              <Button size="small" color="success"
                                aria-label={`Mark modem ${entry.serial} as fixed`}
                                onClick={() => openReleaseAction("fixed", entry)}>
                                Mark as Fixed
                              </Button>
                              <Button size="small" color="error" aria-label={`Dispose modem ${entry.serial}`}
                                onClick={() => openReleaseAction("dispose", entry)}>
                                Dispose
                              </Button>
                            </Stack>
                          ) : (
                            <Stack direction="row" justifyContent="flex-end" flexWrap="wrap">
                              <Button size="small" color="warning"
                                aria-label={`Mark modem ${entry.serial} as defective`}
                                onClick={() => openReleaseAction("broken", entry)}>
                                Mark as Defective
                              </Button>
                              <Button size="small" color="error" aria-label={`Delete release for modem ${entry.serial}`}
                                onClick={() => openReleaseAction("delete", entry)}>
                                Delete
                              </Button>
                            </Stack>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : <Typography color="text.secondary">{brokenOnly ? "No defective modems." : "No modems released yet."}</Typography>)}
        </CardContent>
      </Card>
      <Dialog open={active && isAdmin && Boolean(releaseAction)}
        aria-labelledby="modem-release-action-title"
        onClose={() => { if (!updatingRelease) setReleaseAction(null); }}>
        {releaseAction && (
          <>
            <DialogTitle id="modem-release-action-title">
              {actionLabel}?
            </DialogTitle>
            <DialogContent>
              <DialogContentText>
                {{
                  broken: `Confirm that ${releaseAction.entry.technicianName} has already returned modem ${releaseAction.entry.serial} to the office. It will be recorded as defective.`,
                  fixed: `Mark modem ${releaseAction.entry.serial} as fixed and make it available for a new release?`,
                  delete: `Remove the release to ${releaseAction.entry.technicianName} and return modem ${releaseAction.entry.serial} to office stock?`,
                  dispose: `Permanently remove modem ${releaseAction.entry.serial} from inventory, including its receipt and release records?`
                }[actionType]}
              </DialogContentText>
              {releaseActionError && <Alert severity="error" sx={{ mt: 2 }}>{releaseActionError}</Alert>}
            </DialogContent>
            <DialogActions>
              <Button autoFocus disabled={updatingRelease} onClick={() => setReleaseAction(null)}>Cancel</Button>
              <Button variant="contained" color={{ broken: "warning", fixed: "success", delete: "error", dispose: "error" }[actionType]}
                disabled={updatingRelease} onClick={confirmReleaseAction}>
                {actionLabel}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
      {active && choosing && (
        <AvailableModemsDialog
          queuedSerials={queue.map(({ serial }) => serial)}
          remaining={releaseLimit - queue.length}
          onClose={() => setChoosing(false)}
          onAdd={(serials) => {
            setQueue((previous) => [...previous, ...serials.map((serial) => ({ serial }))]);
            setChoosing(false);
          }}
        />
      )}
    </>
  );
}
