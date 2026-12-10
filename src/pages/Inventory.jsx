import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Tab, Tabs, TextField, Typography
} from "@mui/material";
import { inventory as API, inventoryError } from "../api/inventory";
import { useAuth } from "../context/auth.context";
import PageHeader from "../layout/PageHeader";
import SupplyInventory from "./SupplyInventory";
import SupplyStockIssue from "./SupplyStockIssue";
import ModemRelease from "./ModemRelease";
import CustomerModemReturns, { CustomerModemAssignments } from "./CustomerModemReturns";
import ModemLabelPhoto from "./ModemLabelPhoto";
import { normalizeModemMac } from "../utils/modemLabel";

const modemApi = "/inventory/modems";
const receivedDate = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short"
});

const modemHolder = (modem) => {
  if (modem.pendingCustomerReturn) return `For Receive · ${modem.pendingCustomerReturn.customer}`;
  if (modem.installedClientId) return `Installed · ${modem.installedCustomer}`;
  if (modem.brokenAt) return "Defective · In Office";
  return modem.technicianName || "Office";
};

export default function Inventory() {
  const [section, setSection] = useState("supplies");
  const [assignmentRevision, setAssignmentRevision] = useState(0);

  return (
    <Stack spacing={2}>
      <PageHeader title="Inventory" />
      <Tabs value={section} onChange={(_event, value) => setSection(value)} aria-label="Inventory categories"
        variant="scrollable" scrollButtons="auto">
        <Tab value="supplies" id="supplies-tab" aria-controls="supplies-panel" label="Supplies" />
        <Tab value="issues" id="issues-tab" aria-controls="issues-panel" label="Issue Stock" />
        <Tab value="receive-modems" id="receive-modems-tab" aria-controls="receive-modems-panel" label="Receive Modems" />
        <Tab value="release-modems" id="release-modems-tab" aria-controls="release-modems-panel" label="Release Modems" />
        <Tab value="for-receive" id="for-receive-tab" aria-controls="for-receive-panel" label="For Receive" />
        <Tab value="broken-modems" id="broken-modems-tab" aria-controls="broken-modems-panel" label="Defective Modems" />
      </Tabs>
      <Box role="tabpanel" id="supplies-panel" aria-labelledby="supplies-tab" hidden={section !== "supplies"}>
        {section === "supplies" && <SupplyInventory />}
      </Box>
      <Box role="tabpanel" id="issues-panel" aria-labelledby="issues-tab" hidden={section !== "issues"}>
        {section === "issues" && <SupplyStockIssue />}
      </Box>
      <Box role="tabpanel" id="receive-modems-panel" aria-labelledby="receive-modems-tab" hidden={section !== "receive-modems"}>
        <ModemReceiving active={section === "receive-modems"} />
      </Box>
      <Box role="tabpanel" id="release-modems-panel" aria-labelledby="release-modems-tab" hidden={section !== "release-modems"}>
        <Stack spacing={2}>
          <ModemRelease active={section === "release-modems"} assignmentRevision={assignmentRevision} />
          <CustomerModemAssignments onModemChange={() => setAssignmentRevision(previous => previous + 1)} />
        </Stack>
      </Box>
      <Box role="tabpanel" id="for-receive-panel" aria-labelledby="for-receive-tab" hidden={section !== "for-receive"}>
        {section === "for-receive" && <CustomerModemReturns />}
      </Box>
      <Box role="tabpanel" id="broken-modems-panel" aria-labelledby="broken-modems-tab" hidden={section !== "broken-modems"}>
        {section === "broken-modems" && <ModemRelease active brokenOnly />}
      </Box>
    </Stack>
  );
}

function ModemReceiving({ active }) {
  const { user } = useAuth();
  const isAdmin = String(user?.type || user?.role || "").trim().toUpperCase() === "ADMIN";
  const receiveInput = useRef(null);
  const lookupInput = useRef(null);
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [macInput, setMacInput] = useState("");
  const [readingPhoto, setReadingPhoto] = useState(false);
  const macAddress = normalizeModemMac(macInput);
  const invalidMac = Boolean(macInput.trim() && !macAddress);
  const [receiving, setReceiving] = useState(false);
  const [receiveFeedback, setReceiveFeedback] = useState(null);
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [recent, setRecent] = useState([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteNotice, setDeleteNotice] = useState("");

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setRecentLoading(true);
    setRecentError("");
    API.get(modemApi, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setRecent(data);
    }).catch(error => {
      if (!controller.signal.aborted) setRecentError(inventoryError(error, "Could not load recently received modems."));
    }).finally(() => {
      if (!controller.signal.aborted) setRecentLoading(false);
    });
    return () => controller.abort();
  }, [active, refresh]);

  useEffect(() => {
    if (active) setFound(null);
  }, [active]);

  const receiveModem = async (event) => {
    event.preventDefault();
    if (receiving || !model.trim() || !serial.trim() || invalidMac) return;

    setReceiving(true);
    setReceiveFeedback(null);
    try {
      const { data } = await API.post(modemApi, { model: model.trim(), serial: serial.trim(), macAddress });
      setReceiveFeedback({ severity: "success", text: `Received ${data.serial}.` });
      setSerial("");
      setMacInput("");
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setReceiveFeedback({
        severity: "error",
        text: inventoryError(error, "Could not receive the modem.")
      });
      receiveInput.current?.select();
    } finally {
      setReceiving(false);
      receiveInput.current?.focus();
    }
  };

  const findModem = async (event) => {
    event.preventDefault();
    if (searching || !search.trim()) return;

    setSearching(true);
    setFound(null);
    setSearchError("");
    try {
      const { data } = await API.get(modemApi, { params: { serial: search.trim() } });
      setFound(data);
    } catch (error) {
      setSearchError(inventoryError(error, "Could not find the modem."));
    } finally {
      setSearching(false);
      lookupInput.current?.focus();
      lookupInput.current?.select();
    }
  };

  const deleteModem = async () => {
    if (!isAdmin || deleting || !deleteTarget) return;
    const { serial, receivedAt } = deleteTarget;
    setDeleting(true);
    setDeleteError("");
    setDeleteNotice("");
    try {
      await API.delete(modemApi, { params: { serial, receivedAt } });
      setDeleteNotice(`Deleted modem ${serial}.`);
      setDeleteTarget(null);
      setFound((previous) => previous?.serial === serial ? null : previous);
      setRecent((previous) => previous.filter((modem) => modem.serial !== serial));
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setDeleteError(inventoryError(error, "Could not delete the modem receipt."));
      if ([404, 409].includes(error.response?.status)) {
        setFound((previous) => previous?.serial === serial ? null : previous);
        setRefresh((previous) => previous + 1);
      }
    } finally {
      setDeleting(false);
    }
  };

  const deleteButton = (modem) => isAdmin && modem.receivedAt && !modem.releasedAt &&
    !modem.installedClientId && !modem.pendingCustomerReturn && !modem.brokenAt && (
    <Button type="button" size="small" color="error" aria-label={`Delete modem ${modem.serial}`}
      onClick={() => {
        setDeleteError("");
        setDeleteTarget(modem);
      }}>
      Delete
    </Button>
  );

  return (
    <Stack spacing={2}>
      {deleteNotice && <Alert severity="success">{deleteNotice}</Alert>}
      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <Card variant="outlined" sx={{ flex: 1, borderRadius: 3 }}>
          <CardContent>
            <Stack component="form" onSubmit={receiveModem} spacing={2}>
              <Typography component="h2" variant="h6">Receive Modem</Typography>
              <TextField label="Modem model" size="small" required value={model}
                onChange={(event) => setModel(event.target.value)}
                InputProps={{ readOnly: receiving }} inputProps={{ maxLength: 100 }} />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "flex-start" }}>
                <TextField label="Modem serial number" size="small" required fullWidth value={serial}
                  onChange={(event) => setSerial(event.target.value)}
                  inputRef={receiveInput} autoComplete="off"
                  InputProps={{ readOnly: receiving }} inputProps={{ maxLength: 128 }}
                  helperText="Enter the printed S/N or read it from a sticker photo." />
                <Button type="button" variant="outlined" disabled={receiving}
                  onClick={() => setReadingPhoto(true)} sx={{ flexShrink: 0 }}>Read Modem Photo</Button>
              </Stack>
              <TextField label="MAC address" size="small" value={macInput}
                onChange={(event) => setMacInput(event.target.value)}
                error={invalidMac} InputProps={{ readOnly: receiving }} inputProps={{ maxLength: 17 }}
                helperText={invalidMac ? "Enter a valid 12-digit hexadecimal MAC address." : "Optional"} />
              <Button type="submit" variant="contained" sx={{ alignSelf: "flex-start" }}
                disabled={receiving || !model.trim() || !serial.trim() || invalidMac}>
                {receiving ? "Receiving…" : "Receive Modem"}
              </Button>
              {receiveFeedback && <Alert severity={receiveFeedback.severity}>{receiveFeedback.text}</Alert>}
            </Stack>
          </CardContent>
        </Card>
        <Card variant="outlined" sx={{ flex: 1, borderRadius: 3 }}>
          <CardContent>
            <Stack component="form" onSubmit={findModem} spacing={2}>
              <Typography component="h2" variant="h6">Find Modem</Typography>
              <TextField label="Search serial number" size="small" required value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setFound(null);
                  setSearchError("");
                }}
                inputRef={lookupInput} autoComplete="off"
                InputProps={{ readOnly: searching }} />
              <Button type="submit" variant="outlined" sx={{ alignSelf: "flex-start" }}
                disabled={searching || !search.trim()}>
                {searching ? "Searching…" : "Find Modem"}
              </Button>
              {searchError && <Alert severity="error">{searchError}</Alert>}
              {found && (
                <Box role="status">
                  <Typography fontWeight={700}>{found.model}</Typography>
                  <Typography variant="body2">{found.serial}</Typography>
                  {found.macAddress && <Typography variant="body2">MAC {found.macAddress}</Typography>}
                  <Typography variant="body2">
                    {modemHolder(found)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {found.receivedAt ? `Received ${receivedDate.format(new Date(found.receivedAt))}` : "Recorded from OLT"}
                  </Typography>
                  {deleteButton(found)}
                </Box>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Stack>
      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Typography component="h2" variant="h6">Recently Received</Typography>
          {recentError && <Alert severity="error">{recentError}</Alert>}
          {recentLoading && <Typography role="status">Loading modems…</Typography>}
          {!recentLoading && !recentError && recent.length === 0 && (
            <Typography color="text.secondary">No modems received yet.</Typography>
          )}
          {!recentLoading && !recentError && recent.length > 0 && (
            <TableContainer>
              <Table size="small" aria-label="Recently received modems">
                <TableHead>
                  <TableRow>
                    <TableCell>Serial Number</TableCell>
                    <TableCell>Model</TableCell>
                    <TableCell>Received (Philippine time)</TableCell>
                    <TableCell>Received By</TableCell>
                    <TableCell>Status / Holder</TableCell>
                    {isAdmin && <TableCell align="right">Action</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {recent.map((modem) => (
                    <TableRow key={modem.serial}>
                      <TableCell>{modem.serial}</TableCell>
                      <TableCell>{modem.model}</TableCell>
                      <TableCell>{receivedDate.format(new Date(modem.receivedAt))}</TableCell>
                      <TableCell>{modem.receivedBy}</TableCell>
                      <TableCell>{modemHolder(modem)}</TableCell>
                      {isAdmin && <TableCell align="right">{deleteButton(modem)}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>
      {active && readingPhoto && (
        <ModemLabelPhoto cameraCapture onClose={() => setReadingPhoto(false)}
          onApply={(details) => {
            if (details.model) setModel(details.model);
            setSerial(details.serial);
            setMacInput(details.macAddress);
            setReadingPhoto(false);
          }} />
      )}
      <Dialog open={active && isAdmin && Boolean(deleteTarget)}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        aria-labelledby="delete-modem-title">
        {deleteTarget && (
          <>
            <DialogTitle id="delete-modem-title">Delete modem receipt?</DialogTitle>
            <DialogContent>
              <DialogContentText>
                Remove {deleteTarget.model} ({deleteTarget.serial}) from office stock?
              </DialogContentText>
              {deleteError && <Alert severity="error" sx={{ mt: 1 }}>{deleteError}</Alert>}
            </DialogContent>
            <DialogActions>
              <Button autoFocus disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button>
              <Button color="error" variant="contained" disabled={deleting} onClick={deleteModem}>
                {deleting ? "Deleting…" : "Delete Modem"}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Stack>
  );
}
