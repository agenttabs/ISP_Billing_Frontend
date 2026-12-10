import { useEffect, useState } from "react";
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Typography
} from "@mui/material";
import { inventory, inventoryError, saveClientModemSelection } from "../api/inventory";
import AvailableModemsDialog from "./AvailableModemsDialog";

export default function ClientInstalledModem({ clientId, selection, onSelect, onSavingChange, clientSaving, sx }) {
  const [modem, setModem] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [checkingOlt, setCheckingOlt] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const endpoint = `/inventory/modems/client/${encodeURIComponent(clientId)}`;
  const serial = selection?.serial;
  const disabled = saving || clientSaving;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    inventory.get(endpoint, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setModem(data.modem);
      if (data.replacement || data.modem) onSelect(data.replacement || null);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(inventoryError(error, "Could not load the modem assignment."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [endpoint, onSelect, refresh]);

  const selectModem = (selected) => {
    onSelect(selected);
    setFeedback(null);
  };

  const assign = async () => {
    if (!serial || (modem && !selection.previousSerial) || loading || disabled) return;
    setSaving(true);
    onSavingChange(true);
    setFeedback(null);
    try {
      await saveClientModemSelection(clientId, selection);
      setFeedback({ severity: "success", text: selection.previousSerial
        ? `${serial} is now installed. The previous modem is in For Receive.`
        : `${serial} assigned to this customer.` });
      onSelect(null);
      setLoading(true);
      setRefresh(previous => previous + 1);
    } catch (error) {
      setFeedback({ severity: "error", text: inventoryError(error, "Could not assign the modem.") });
      setLoading(true);
      setRefresh(previous => previous + 1);
    } finally {
      setSaving(false);
      onSavingChange(false);
    }
  };

  return (
    <Paper component="section" aria-labelledby="client-installed-modem-title" elevation={0} sx={sx}>
      <Stack spacing={1}>
        <Typography id="client-installed-modem-title" component="h2"
          sx={{ fontWeight: 700, fontSize: "0.9rem", color: "#0f172a" }}>Installed Modem</Typography>
        {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
        {loading ? <Typography variant="body2" role="status">Loading modem assignment…</Typography> : loadError ? (
          <Alert severity="error" action={
            <Button onClick={() => setRefresh(previous => previous + 1)} color="inherit">Retry</Button>
          }>{loadError}</Alert>
        ) : modem ? (
          <Stack spacing={1.5}>
            <Chip size="small" color="success" label="Installed" sx={{ alignSelf: "flex-start" }} />
            <ModemDetails modem={modem} olt={modem.installationSource === "olt" ? modem.oltInstallation : null} />
            {!selection?.pending && (
              <Button size="small" variant="outlined" onClick={() => setChoosing(true)}
                disabled={disabled} sx={{ alignSelf: "flex-start" }}>
                Change Modem
              </Button>
            )}
          </Stack>
        ) : selection?.previousSerial ? null : (
          <Stack spacing={1.5}>
            {selection
              ? <ModemDetails modem={selection} olt={selection.olt} />
              : <Typography variant="body2" color="text.secondary">No modem assigned.</Typography>}
            <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
              <Button size="small" variant="outlined" onClick={() => setChoosing(true)} disabled={disabled}>
                {serial ? "Change Modem" : "Choose Modem"}
              </Button>
              <Button size="small" variant="outlined" onClick={() => setCheckingOlt(true)} disabled={disabled}>
                OLT Sync
              </Button>
              {serial && (
                <>
                  <Button size="small" variant="contained" onClick={assign} disabled={disabled}>
                    {saving ? "Assigning…" : selection.recordInstalled ? "Record Installed Modem" : "Assign Modem"}
                  </Button>
                  <Button size="small" onClick={() => selectModem(null)} disabled={disabled}>Clear</Button>
                </>
              )}
            </Stack>
          </Stack>
        )}
        {!loading && !loadError && selection?.previousSerial && (
          <Stack spacing={1}>
            <Alert severity="info">
              Replacement modem {serial}. The previous modem {selection.previousSerial} goes to For Receive.
            </Alert>
            {selection.olt && <ModemDetails modem={selection} olt={selection.olt} />}
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button size="small" variant="contained" onClick={assign} disabled={disabled}>
                {saving ? "Replacing…" : selection.pending ? "Finish Replacement" : "Save Replacement"}
              </Button>
              {!selection.pending && (
                <>
                  <Button size="small" variant="outlined" onClick={() => setCheckingOlt(true)} disabled={disabled}>
                    OLT Sync
                  </Button>
                  <Button size="small" onClick={() => selectModem(null)} disabled={disabled}>Clear</Button>
                </>
              )}
            </Stack>
          </Stack>
        )}
      </Stack>
      {choosing && (
        <AvailableModemsDialog releasedOnly onClose={() => setChoosing(false)}
          onAdd={([selected]) => {
            selectModem({ serial: selected, ...(modem && { previousSerial: modem.serial }) });
            setChoosing(false);
          }} />
      )}
      {checkingOlt && (!modem || selection?.previousSerial) && (
        <ClientOltCheck clientId={clientId}
          replacementSerial={selection?.previousSerial ? serial : undefined}
          onClose={() => setCheckingOlt(false)}
          onSelect={(selected) => {
            selectModem(selection?.previousSerial
              ? { ...selected, previousSerial: selection.previousSerial }
              : selected);
            setCheckingOlt(false);
          }} />
      )}
    </Paper>
  );
}

function ModemDetails({ modem, olt }) {
  const fields = [
    ["Model", modem.model],
    ["Serial number", modem.serial],
    ["Technology", olt?.technology],
    ["OLT ONU port", olt?.port],
    ["MikroTik MAC", olt?.mikrotikMac],
    ["ONU MAC", modem.macAddress]
  ];

  return (
    <Box component="dl" sx={{
      m: 0, display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
      columnGap: 2, rowGap: 1.5
    }}>
      {fields.filter(([, value]) => Boolean(value)).map(([label, value]) => (
        <div key={label}>
          <Typography component="dt" variant="body2" color="text.secondary">{label}</Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0, fontWeight: 600, overflowWrap: "anywhere" }}>
            {value}
          </Typography>
        </div>
      ))}
    </Box>
  );
}

function ClientOltCheck({ clientId, replacementSerial, onClose, onSelect }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    inventory.get(`/olt-lookup/client/${encodeURIComponent(clientId)}`, {
      signal: controller.signal, timeout: 120000
    }).then(({ data }) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((err) => {
      if (!controller.signal.aborted) setError(inventoryError(err, "Could not check the client's OLT information."));
    });
    return () => controller.abort();
  }, [clientId]);

  const onu = result?.onu;
  const match = result?.inventoryMatch;
  const candidate = match?.modem;
  const matchesReplacement = !replacementSerial ||
    (candidate?.serial.toUpperCase() === replacementSerial.toUpperCase() && !match.recordInstalled);
  const fields = [
    ["MikroTik MAC", result?.macAddress],
    ["Technology", onu?.technology],
    ["ONU serial number", onu && (onu.serial || "Unavailable on the OLT")],
    ["OLT ONU port", onu?.oltPort],
    ["ONU model", onu?.model],
    ["ONU MAC", onu?.onuMac]
  ];

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="client-olt-check-title">
      <DialogTitle id="client-olt-check-title">OLT Sync</DialogTitle>
      <DialogContent dividers>
        {!result && !error && <Typography role="status">Checking MikroTik and the OLT…</Typography>}
        {error && <Alert severity="error">{error}</Alert>}
        {result?.message && <Alert severity="info">{result.message}</Alert>}
        {result?.macAddress && (
          <Stack component="dl" spacing={1}>
            {fields.filter(([, value]) => Boolean(value)).map(([label, value]) => (
              <div key={label}>
                <Typography component="dt" variant="body2" color="text.secondary">{label}</Typography>
                <Typography component="dd" sx={{ m: 0, overflowWrap: "anywhere" }}>{value}</Typography>
              </div>
            ))}
          </Stack>
        )}
        {replacementSerial && onu && !matchesReplacement && (
          <Alert severity="warning">
            OLT Sync could not verify the selected replacement {replacementSerial}.
          </Alert>
        )}
        {candidate && matchesReplacement && match.matchedBy && (
          <Alert severity="success">
            Inventory match by {match.matchedBy} · {candidate.model} · {candidate.serial}
          </Alert>
        )}
        {candidate && matchesReplacement && match.recordInstalled && (
          <Alert severity="info">You can record this modem as already installed on this client.</Alert>
        )}
        {match?.message && <Alert severity="info">{match.message}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        {candidate && matchesReplacement && (
          <Button variant="contained" onClick={() => onSelect({
            ...candidate,
            model: replacementSerial ? onu.model || candidate.model : candidate.model,
            macAddress: onu.onuMac,
            recordInstalled: match.recordInstalled,
            olt: { technology: onu.technology, port: onu.oltPort, mikrotikMac: result.macAddress }
          })}>
            {replacementSerial ? "Use for Replacement" : "Use for Installed Modem"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
