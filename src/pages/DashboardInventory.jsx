import { useEffect, useState } from "react";
import {
  Alert, Button, Card, CardContent, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, Typography
} from "@mui/material";
import { Link } from "react-router-dom";
import { inventory as API } from "../api/inventory";

const formatCount = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 3 });

export default function DashboardInventory() {
  const [inventory, setInventory] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    API.get("/inventory/summary", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setInventory(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  return (
    <Card sx={{ borderRadius: 3, mt: 2.25 }}>
      <CardContent>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Typography component="h2" variant="h6">Inventory</Typography>
          <Button component={Link} to="/inventory" size="small">Open Inventory</Button>
        </Stack>
        {failed && <Alert severity="error">Could not load inventory counts.</Alert>}
        {!inventory && !failed && <Typography role="status">Loading inventory counts…</Typography>}
        {inventory && (
          <>
            <Typography variant="body2" color="text.secondary">
              {formatCount.format(inventory.modems)} registered modems · {formatCount.format(inventory.modemsInstalled ?? 0)} installed · {formatCount.format(inventory.modemsForReceive ?? 0)} for receive · {formatCount.format(inventory.modemsBroken ?? 0)} defective in office · {formatCount.format(inventory.supplyTypes)} supply types
            </Typography>
            <Table size="small" aria-label="Inventory counts" sx={{ mt: 1 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Stock</TableCell>
                  <TableCell align="right">In Office</TableCell>
                  <TableCell align="right">With Technicians</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                <TableRow>
                  <TableCell>Modems / ONUs</TableCell>
                  <TableCell align="right">{formatCount.format(inventory.modemsInOffice)}</TableCell>
                  <TableCell align="right">{formatCount.format(inventory.modemsWithTechnicians)}</TableCell>
                </TableRow>
                {inventory.supplyUnits.map(({ unit, inOffice, withTechnicians }) => (
                  <TableRow key={unit}>
                    <TableCell sx={{ textTransform: "capitalize" }}>Supplies ({unit})</TableCell>
                    <TableCell align="right">{formatCount.format(inOffice)}</TableCell>
                    <TableCell align="right">{formatCount.format(withTechnicians)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </CardContent>
    </Card>
  );
}
