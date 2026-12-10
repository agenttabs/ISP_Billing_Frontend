import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle,
  MenuItem, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Typography
} from "@mui/material";
import { inventory as API, inventoryError, inventoryRequestId } from "../api/inventory";

const suppliesApi = "/inventory/supplies";
const units = ["piece", "meter", "box", "roll", "pack", "set"];
const blankItem = { name: "", code: "", unit: "piece", openingQuantity: "0" };
const emptyReceipt = { code: "", quantity: "" };
const formatQuantity = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 3 });

const focusQuantityOnEnter = (event, input) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  input.current?.focus();
};

export default function SupplyInventory() {
  const pendingReceipt = useRef(null);
  const quantityInput = useRef(null);
  const openingQuantityInput = useRef(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [newItem, setNewItem] = useState(null);
  const [receipt, setReceipt] = useState(emptyReceipt);
  const [saving, setSaving] = useState(false);
  const [itemError, setItemError] = useState("");
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    API.get(suppliesApi, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setItems(data);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(inventoryError(error, "Could not load supplies."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);

  const searchTerm = search.trim().toLowerCase();
  const visibleItems = items.filter((item) => (
    item.name.toLowerCase().includes(searchTerm) || item.code.toLowerCase().includes(searchTerm)
  ));
  const selectedItem = items.find((item) => item.code.toUpperCase() === receipt.code.trim().toUpperCase());

  const addItem = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setItemError("");
    setFeedback(null);
    try {
      const { data } = await API.post(suppliesApi, {
        ...newItem, openingQuantity: Number(newItem.openingQuantity)
      });
      setNewItem(null);
      setSearch("");
      setFeedback({ severity: "success", text: `Added ${data.name}.` });
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setItemError(inventoryError(error, "Could not add the item."));
    } finally {
      setSaving(false);
    }
  };

  const receiveStock = async (event) => {
    event.preventDefault();
    if (saving || !selectedItem || Number(receipt.quantity) <= 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const details = { code: selectedItem.code, quantity: Number(receipt.quantity) };
      const signature = JSON.stringify(details);
      if (pendingReceipt.current?.signature !== signature) {
        pendingReceipt.current = { signature, id: inventoryRequestId() };
      }
      const { data } = await API.post(suppliesApi + "/receive", { ...details, requestId: pendingReceipt.current.id });
      pendingReceipt.current = null;
      setReceipt(emptyReceipt);
      setFeedback({ severity: "success", text: `Stock received for ${data.name}. On hand: ${formatQuantity.format(data.quantity)}.` });
      setRefresh((previous) => previous + 1);
    } catch (error) {
      setFeedback({ severity: "error", text: inventoryError(error, "Could not receive stock.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={2}>
      {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack component="form" onSubmit={receiveStock} spacing={2}>
            <Typography component="h2" variant="h6">Receive Stock</Typography>
            <Box sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
              gap: 1.5
            }}>
              <TextField select label="Supply item" size="small" fullWidth required disabled={saving}
                value={selectedItem?.code || ""}
                SelectProps={{ native: true }}
                InputLabelProps={{ shrink: true }}
                onChange={(event) => setReceipt({ ...receipt, code: event.target.value })}>
                <option value="">Select an item</option>
                {items.map((item) => (
                  <option key={item.code} value={item.code}>{item.name} ({item.code})</option>
                ))}
              </TextField>
              <TextField label="Scan barcode or enter code" size="small" fullWidth autoComplete="off"
                value={receipt.code} disabled={saving}
                onKeyDown={(event) => focusQuantityOnEnter(event, quantityInput)}
                onChange={(event) => setReceipt({ ...receipt, code: event.target.value })} />
            </Box>
            <Box sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 160px) auto" },
              gap: 1.5,
              justifyContent: { sm: "start" },
              alignItems: "center"
            }}>
              <TextField label="Quantity" size="small" fullWidth required type="number" value={receipt.quantity}
                disabled={saving} inputRef={quantityInput}
                onChange={(event) => setReceipt({ ...receipt, quantity: event.target.value })}
                inputProps={{ min: selectedItem?.unit === "meter" ? 0.001 : 1, step: selectedItem?.unit === "meter" ? 0.001 : 1 }} />
              <Button type="submit" variant="contained" sx={{ minHeight: 40 }}
                disabled={saving || !selectedItem || Number(receipt.quantity) <= 0}>
                Receive Stock
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1.5}>
            <TextField label="Search supplies by name or code" type="search" size="small" value={search}
              onChange={(event) => setSearch(event.target.value)} sx={{ flex: 1 }} />
            <Button variant="outlined" disabled={saving} onClick={() => {
              setItemError("");
              setNewItem(blankItem);
            }}>Add Item</Button>
          </Stack>
          {loading && <Typography role="status" sx={{ mt: 2 }}>Loading supplies…</Typography>}
          {loadError && <Alert severity="error" sx={{ mt: 2 }} action={
            <Button color="inherit" onClick={() => setRefresh(previous => previous + 1)}>Retry</Button>
          }>{loadError}</Alert>}
          {!loading && !loadError && (visibleItems.length ? (
            <TableContainer sx={{ mt: 2 }}>
              <Table size="small" aria-label="Supply stock">
                <TableHead>
                  <TableRow>
                    <TableCell>Item</TableCell>
                    <TableCell>Code / Barcode</TableCell>
                    <TableCell>Unit</TableCell>
                    <TableCell align="right">On Hand</TableCell>
                    <TableCell align="right">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visibleItems.map((item) => (
                    <TableRow key={item.code}>
                      <TableCell>{item.name}</TableCell>
                      <TableCell>{item.code}</TableCell>
                      <TableCell>{item.unit}</TableCell>
                      <TableCell align="right">{formatQuantity.format(item.quantity)}</TableCell>
                      <TableCell align="right">
                        <Button size="small" disabled={saving} onClick={() => {
                          setReceipt({ code: item.code, quantity: "" });
                          quantityInput.current?.focus();
                        }}>Receive</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Typography color="text.secondary" sx={{ mt: 2 }}>
              {searchTerm ? "No matching supplies." : "No supply items added yet."}
            </Typography>
          ))}
        </CardContent>
      </Card>
      <Dialog open={Boolean(newItem)} onClose={() => { if (!saving) setNewItem(null); }}
        maxWidth="xs" fullWidth aria-labelledby="new-supply-title">
        {newItem && (
          <Stack component="form" onSubmit={addItem}>
            <DialogTitle id="new-supply-title">Add Supply Item</DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ pt: 1 }}>
                {itemError && <Alert severity="error">{itemError}</Alert>}
                <TextField autoFocus label="Item name" required fullWidth value={newItem.name}
                  disabled={saving} inputProps={{ maxLength: 100 }}
                  onChange={(event) => setNewItem({ ...newItem, name: event.target.value })} />
                <TextField label="Item code or barcode" required fullWidth value={newItem.code}
                  autoComplete="off" disabled={saving}
                  onKeyDown={(event) => focusQuantityOnEnter(event, openingQuantityInput)}
                  onChange={(event) => setNewItem({ ...newItem, code: event.target.value })}
                  helperText="Scan the package barcode or assign your own code." />
                <TextField select label="Unit" value={newItem.unit} disabled={saving}
                  onChange={(event) => setNewItem({ ...newItem, unit: event.target.value })}>
                  {units.map((unit) => <MenuItem key={unit} value={unit}>{unit}</MenuItem>)}
                </TextField>
                <TextField label="Opening quantity" type="number" value={newItem.openingQuantity}
                  disabled={saving} inputRef={openingQuantityInput}
                  inputProps={{ min: 0, step: newItem.unit === "meter" ? 0.001 : 1 }}
                  onChange={(event) => setNewItem({ ...newItem, openingQuantity: event.target.value })} />
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setNewItem(null)} disabled={saving}>Cancel</Button>
              <Button type="submit" variant="contained" disabled={saving || !newItem.name.trim() || !newItem.code.trim()}>
                Add Item
              </Button>
            </DialogActions>
          </Stack>
        )}
      </Dialog>
    </Stack>
  );
}
