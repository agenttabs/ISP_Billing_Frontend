import { useEffect, useState } from "react";
import {
  Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Radio, Stack, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography
} from "@mui/material";
import { inventory as API, inventoryError } from "../api/inventory";

export default function AvailableModemsDialog({ queuedSerials = [], remaining = 1, releasedOnly = false, onClose, onAdd }) {
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [modems, setModems] = useState([]);
  const [hasNext, setHasNext] = useState(false);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    API.get("/inventory/modems/available", {
      params: { search, page, ...(releasedOnly && { stock: "released" }) }, signal: controller.signal
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setModems(data.rows);
      setHasNext(data.hasNext);
    }).catch((err) => {
      if (!controller.signal.aborted) setError(inventoryError(err, "Could not load available modems."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [search, page, refresh, releasedOnly]);

  const queued = new Set(queuedSerials.map((serial) => serial.toUpperCase()));
  const SelectionControl = releasedOnly ? Radio : Checkbox;
  const applySearch = (event) => {
    event.preventDefault();
    setSearch(draftSearch.trim());
    setPage(1);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="available-modems-title">
      <DialogTitle id="available-modems-title">{releasedOnly ? "Choose Released Modem" : "Available Modems"}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1} onSubmit={applySearch}>
            <TextField label={releasedOnly ? "Search serial, model, or technician" : "Search by serial number or model"}
              type="search" size="small" fullWidth
              value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)}
              inputProps={{ maxLength: 128 }} />
            <Button type="submit" variant="outlined" disabled={loading}>Search</Button>
          </Stack>
          {loading && <Typography role="status">Loading modems…</Typography>}
          {error && <Alert severity="error" action={
            <Button color="inherit" onClick={() => setRefresh((previous) => previous + 1)}>Retry</Button>
          }>{error}</Alert>}
          {!loading && !error && (modems.length ? (
            <TableContainer>
              <Table size="small" aria-label={releasedOnly ? "Modems with technicians" : "Office modem stock"}>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">Select</TableCell>
                    <TableCell>Serial Number</TableCell>
                    <TableCell>Model</TableCell>
                    {releasedOnly && <TableCell>Technician</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {modems.map(({ serial, model, technicianName }) => {
                    const added = queued.has(serial.toUpperCase());
                    const checked = selected.includes(serial);
                    return (
                      <TableRow key={serial}>
                        <TableCell padding="checkbox">
                          <SelectionControl checked={added || checked}
                            disabled={added || (!releasedOnly && !checked && selected.length >= remaining)}
                            inputProps={{ "aria-label": added ? `Modem ${serial} already added` : `Select modem ${serial}` }}
                            onChange={(event) => {
                              setSelected((previous) => releasedOnly ? [serial] : event.target.checked
                                ? [...previous, serial]
                                : previous.filter((code) => code !== serial));
                            }} />
                        </TableCell>
                        <TableCell>{serial}</TableCell>
                        <TableCell>{model}</TableCell>
                        {releasedOnly && <TableCell>{technicianName || "—"}</TableCell>}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          ) : <Typography color="text.secondary">
            {releasedOnly ? "No released modems found." : "No available modems found."}
          </Typography>)}
          {(page > 1 || hasNext) && (
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end">
              <Button disabled={loading || page <= 1} onClick={() => setPage((previous) => previous - 1)}>Previous</Button>
              <Typography variant="body2">Page {page}</Typography>
              <Button disabled={loading || !hasNext} onClick={() => setPage((previous) => previous + 1)}>Next</Button>
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!selected.length} onClick={() => onAdd(selected)}>
          {releasedOnly ? "Choose Modem" : `Add Selected${selected.length ? ` (${selected.length})` : ""}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
