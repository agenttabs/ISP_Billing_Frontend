import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  ButtonBase,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from "@mui/material";
import PeopleAltOutlinedIcon from "@mui/icons-material/PeopleAltOutlined";
import RouterOutlinedIcon from "@mui/icons-material/RouterOutlined";
import WifiTetheringOutlinedIcon from "@mui/icons-material/WifiTetheringOutlined";
import PowerSettingsNewOutlinedIcon from "@mui/icons-material/PowerSettingsNewOutlined";
import EventAvailableOutlinedIcon from "@mui/icons-material/EventAvailableOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import AccountBalanceOutlinedIcon from "@mui/icons-material/AccountBalanceOutlined";
import PointOfSaleOutlinedIcon from "@mui/icons-material/PointOfSaleOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import API from "../api/api";
import { useAuth } from "../context/auth.context";
import PageHeader from "../layout/PageHeader";
import DashboardInventory from "./DashboardInventory";
import { formatCollectionDate } from "../utils/collectionDate";

const statCards = [
  {
    group: "Client Status",
    key: "ipoeClients",
    title: "Active IPOE",
    icon: <WifiTetheringOutlinedIcon />,
    color: "#b45309"
  },
  {
    group: "Client Status",
    key: "pppoeClients",
    title: "Active PPPOE",
    icon: <RouterOutlinedIcon />,
    color: "#0f766e"
  },
  {
    group: "Client Status",
    key: "activeClients",
    title: "Total Active",
    icon: <PeopleAltOutlinedIcon />,
    color: "#1d4ed8"
  },
  {
    group: "Attention",
    key: "forDisconnectionToday",
    title: "For Disconnection Today",
    icon: <PowerSettingsNewOutlinedIcon />,
    color: "#b91c1c",
    clickable: true,
    endpoint: "/dashboard/disconnection-today",
    dialogTitle: "For Disconnection Today",
    emptyMessage: "No client is scheduled for disconnection today."
  },
  {
    group: "Attention",
    key: "dueToday",
    title: "Due Today",
    icon: <EventAvailableOutlinedIcon />,
    color: "#7c3aed",
    clickable: true,
    endpoint: "/dashboard/due-today",
    dialogTitle: "Due Today",
    emptyMessage: "No unpaid client is due today."
  },
  {
    group: "Attention",
    key: "pastDueUnpaid",
    title: "Past Due Not Yet Paid",
    icon: <WarningAmberOutlinedIcon />,
    color: "#ea580c",
    clickable: true,
    endpoint: "/dashboard/past-due-unpaid",
    dialogTitle: "Past Due Not Yet Paid",
    emptyMessage: "No unpaid client is currently past due."
  },
  {
    group: "Collection Today",
    key: "gcashPayment",
    countKey: "gcashPaidClients",
    title: "GCash Payment Today",
    icon: <AccountBalanceWalletOutlinedIcon />,
    color: "#0891b2",
    format: "currency",
    clickable: true,
    endpoint: "/dashboard/collections/gcash",
    dialogTitle: "GCash Payment Today",
    emptyMessage: "No GCash payment found for today.",
    listType: "collection"
  },
  {
    group: "Collection Today",
    key: "paymayaPayment",
    countKey: "paymayaPaidClients",
    title: "PayMaya Payment Today",
    icon: <PaymentsOutlinedIcon />,
    color: "#16a34a",
    format: "currency",
    clickable: true,
    endpoint: "/dashboard/collections/paymaya",
    dialogTitle: "PayMaya Payment Today",
    emptyMessage: "No PayMaya payment found for today.",
    listType: "collection"
  },
  {
    group: "Collection Today",
    key: "bankPayment",
    countKey: "bankPaidClients",
    title: "Bank Payment Today",
    icon: <AccountBalanceOutlinedIcon />,
    color: "#4338ca",
    format: "currency",
    clickable: true,
    endpoint: "/dashboard/collections/bank",
    dialogTitle: "Bank Payment Today",
    emptyMessage: "No bank payment found for today.",
    listType: "collection"
  },
  {
    group: "Collection Today",
    key: "cashPayment",
    countKey: "cashPaidClients",
    title: "Cash Payment Today",
    icon: <PointOfSaleOutlinedIcon />,
    color: "#ca8a04",
    format: "currency",
    clickable: true,
    endpoint: "/dashboard/collections/cash",
    dialogTitle: "Cash Payment Today",
    emptyMessage: "No cash payment found for today.",
    listType: "collection"
  },
  {
    group: "Collection Today",
    key: "expenseToday",
    countKey: "expenseTodayRecords",
    title: "Expense Today",
    icon: <ReceiptLongOutlinedIcon />,
    color: "#dc2626",
    format: "currency",
    clickable: true,
    endpoint: "/dashboard/expenses-today",
    dialogTitle: "Expense Today",
    emptyMessage: "No expense found for today.",
    listType: "expense",
    countLabel: "expense record(s)"
  },
  {
    group: "Collection Today",
    key: "cashOnHand",
    title: "Cash on Hand",
    icon: <AccountBalanceWalletOutlinedIcon />,
    color: "#0f766e",
    format: "currency",
    cashierOnly: true,
    description: "Cash collected today minus expenses today"
  }
];

const groupedStatCards = statCards.reduce((acc, card) => {
  const groupName = card.group || "Overview";
  if (!acc[groupName]) {
    acc[groupName] = [];
  }
  acc[groupName].push(card);
  return acc;
}, {});

const groupOrder = ["Client Status", "Collection Today", "Attention"];

const canViewDashboardGroup = (groupName, userType) => {
  if (groupName === "Client Status") {
    return userType === "ADMIN";
  }

  if (groupName === "Collection Today") {
    return userType === "ADMIN" || userType === "CASHIER";
  }

  if (groupName === "Attention") {
    return userType === "ADMIN" || userType === "CASHIER" || userType === "TECHNICIAN";
  }

  return true;
};

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2
  }).format(Number(value || 0));

const normalizePaymentMethod = (value) =>
  String(value || "")
    .trim()
    .toUpperCase();

const getEarningMethod = (row) =>
  normalizePaymentMethod(row?.MOP || row?.Type || row?.PaymentMethod);

const getEarningAmount = (row) => Number(row?.Cash || row?.TotalAmount || 0);

const getEarningAccountKey = (row) =>
  String(row?.AccountName || row?.ClientName || row?._id || "").trim();

const buildCollectionSummaryFromEarnings = (rows = []) => {
  const totals = {
    gcashPayment: 0,
    paymayaPayment: 0,
    bankPayment: 0,
    cashPayment: 0,
    gcashPaidClients: 0,
    paymayaPaidClients: 0,
    bankPaidClients: 0,
    cashPaidClients: 0
  };
  const paidClientSets = {
    GCASH: new Set(),
    PAYMAYA: new Set(),
    BANK: new Set(),
    CASH: new Set()
  };

  rows.forEach((row) => {
    const method = getEarningMethod(row);
    const amount = getEarningAmount(row);
    const accountKey = getEarningAccountKey(row);

    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    if (method === "GCASH") {
      totals.gcashPayment += amount;
      if (accountKey) paidClientSets.GCASH.add(accountKey);
    } else if (method === "PAYMAYA") {
      totals.paymayaPayment += amount;
      if (accountKey) paidClientSets.PAYMAYA.add(accountKey);
    } else if (method === "BANK") {
      totals.bankPayment += amount;
      if (accountKey) paidClientSets.BANK.add(accountKey);
    } else if (method === "CASH") {
      totals.cashPayment += amount;
      if (accountKey) paidClientSets.CASH.add(accountKey);
    }
  });

  totals.gcashPaidClients = paidClientSets.GCASH.size;
  totals.paymayaPaidClients = paidClientSets.PAYMAYA.size;
  totals.bankPaidClients = paidClientSets.BANK.size;
  totals.cashPaidClients = paidClientSets.CASH.size;

  return totals;
};

const mapEarningToCollectionRow = (row) => ({
  rowId: String(row?._id || row?.Invoice || row?.AccountName || Math.random()),
  transactionDate: row?.TransactionDate || row?.createdAt || "",
  collectionDate: row?.CollectionDate || "",
  accountName: row?.AccountName || "-",
  clientName: row?.ClientName || row?.Item || "-",
  method: getEarningMethod(row),
  reference: row?.MOPRef || row?.ReferenceNumber || row?.TransactionCode || "-",
  receiptNumber: row?.PaymentReceipt || row?.Invoice || row?.TransactionCode || "-",
  amount: getEarningAmount(row),
  createdBy: row?.DeclaredBy || row?.CreatedBy || row?.CreatedById || "-"
});

export default function DashboardPage() {
  const { user } = useAuth();
  const userType = String(user?.type || user?.role || "").trim().toUpperCase();
  const visibleGroupOrder = groupOrder.filter((groupName) =>
    canViewDashboardGroup(groupName, userType)
  );
  const [summary, setSummary] = useState({});
  const [loadErrors, setLoadErrors] = useState({});
  const [listDialogOpen, setListDialogOpen] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [listRows, setListRows] = useState([]);
  const [listError, setListError] = useState("");
  const [listDialogTitle, setListDialogTitle] = useState("");
  const [listDialogType, setListDialogType] = useState("client");
  const [listEmptyMessage, setListEmptyMessage] = useState("");
  const [cashierEarningsRows, setCashierEarningsRows] = useState([]);

  useEffect(() => {
    if (!userType) return;
    const controller = new AbortController();
    setSummary({});
    setCashierEarningsRows([]);
    setLoadErrors({});

    const load = async (section, path, params, getValues) => {
      try {
        const { data } = await API.get(path, { params, signal: controller.signal });
        if (controller.signal.aborted) return;
        const values = getValues(data);
        setSummary((previous) => ({ ...previous, ...values }));
      } catch (err) {
        if (!controller.signal.aborted) {
          const message = err.response?.data?.error;
          setLoadErrors((previous) => ({ ...previous, [section]: message || "Request failed." }));
        }
      }
    };

    load("Overview", "/dashboard/summary", undefined, (data) => {
      if (userType !== "CASHIER") return data;
      const { forDisconnectionToday, dueToday, pastDueUnpaid } = data;
      return { forDisconnectionToday, dueToday, pastDueUnpaid };
    });
    if (userType === "CASHIER") {
      load("Collections", "/earnings", { view: "dashboard" }, (data) => {
        const rows = Array.isArray(data) ? data : [];
        setCashierEarningsRows(rows);
        return buildCollectionSummaryFromEarnings(rows);
      });
    }
    if (userType === "ADMIN" || userType === "CASHIER") {
      load("Expenses", "/dashboard/expenses-today", { summaryOnly: "1" }, (data) => ({
        expenseToday: Number(data.amount || 0),
        expenseTodayRecords: Number(data.total || 0)
      }));
    }
    return () => controller.abort();
  }, [userType, user?.id, user?.username]);

  const cashOnHand = summary.cashPayment != null && summary.expenseToday != null
    ? (Math.round(summary.cashPayment * 100) - Math.round(summary.expenseToday * 100)) / 100
    : null;

  const openListDialog = async (card) => {
    try {
      setListDialogTitle(card.dialogTitle || card.title || "Client List");
      setListDialogType(card.listType || "client");
      setListEmptyMessage(card.emptyMessage || "No client found.");
      setListDialogOpen(true);
      setListLoading(true);

      if (userType === "CASHIER" && card.listType === "collection") {
        const method = normalizePaymentMethod(card.endpoint?.split("/").pop());
        const rows = cashierEarningsRows
          .filter((row) => getEarningMethod(row) === method)
          .map(mapEarningToCollectionRow)
          .sort((a, b) => new Date(b.transactionDate || 0) - new Date(a.transactionDate || 0));

        setListRows(rows);
        setListError("");
        return;
      }

      const { data } = await API.get(card.endpoint);
      setListRows(Array.isArray(data?.rows) ? data.rows : []);
      setListError("");
    } catch (err) {
      setListRows([]);
      setListError(err.response?.data?.error || "Failed to load dashboard client list.");
    } finally {
      setListLoading(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome, ${user?.name || user?.username}.`}
        action={
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Chip label={`Logged in as ${user?.type || "USER"}`} size="small" />
            <Chip label={`Username: ${user?.username || "-"}`} size="small" />
          </Stack>
        }
      />

      {Object.entries(loadErrors).map(([section, message]) => (
        <Alert key={section} severity="error">{section} could not load. {message}</Alert>
      ))}

      <Stack spacing={2.25}>
        {visibleGroupOrder.map((groupName) =>
          groupedStatCards[groupName]?.length ? (
            <Box key={groupName}>
              <Typography
                sx={{
                  mb: 1.25,
                  fontSize: "0.88rem",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                  color: "#475569",
                  textTransform: "uppercase"
                }}
              >
                {groupName}
              </Typography>
              <Grid container spacing={2}>
                {groupedStatCards[groupName].filter((card) => !card.cashierOnly || userType === "CASHIER").map((card) => {
                  const value = card.key === "cashOnHand" ? cashOnHand : summary[card.key];
                  const canOpen = card.clickable && value != null;
                  return (
                    <Grid
                      item
                      xs={12}
                      md={groupName === "Collection Today" ? 6 : 4}
                      xl={groupName === "Collection Today" ? 3 : 4}
                      key={card.key}
                    >
                      <Card sx={{ borderRadius: 3, height: "100%" }}>
                        <ButtonBase
                          onClick={canOpen ? () => openListDialog(card) : undefined}
                          sx={{
                            width: "100%",
                            height: "100%",
                            display: "block",
                            textAlign: "left",
                            borderRadius: 3,
                            cursor: canOpen ? "pointer" : "default"
                          }}
                        >
                          <CardContent sx={{ p: 2.25 }}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center">
                              <Box>
                                <Typography color="text.secondary" sx={{ mb: 0.75, fontSize: "0.84rem" }}>
                                  {card.title}
                                </Typography>
                                <Typography variant="h4" sx={{ fontWeight: 700, lineHeight: 1.05 }}>
                                  {value == null ? "—" : card.format === "currency" ? formatCurrency(value) : value}
                                </Typography>
                                {card.description && (
                                  <Typography sx={{ mt: 0.75, fontSize: "0.76rem", color: "#64748b" }}>
                                    {card.description}
                                  </Typography>
                                )}
                                {card.countKey && value != null ? (
                                  <Typography sx={{ mt: 0.75, fontSize: "0.76rem", color: "#64748b" }}>
                                    {summary?.[card.countKey] ?? 0} {card.countLabel || "client(s) paid"}
                                  </Typography>
                                ) : null}
                                {canOpen ? (
                                  <Typography sx={{ mt: 0.75, fontSize: "0.76rem", color: "#64748b" }}>
                                    Click to view list
                                  </Typography>
                                ) : null}
                              </Box>
                              <Box
                                sx={{
                                  width: 48,
                                  height: 48,
                                  borderRadius: 2.5,
                                  display: "grid",
                                  placeItems: "center",
                                  color: "#fff",
                                  bgcolor: card.color,
                                  "& svg": {
                                    fontSize: 24
                                  }
                                }}
                              >
                                {card.icon}
                              </Box>
                            </Stack>
                          </CardContent>
                        </ButtonBase>
                      </Card>
                    </Grid>
                  );
                })}
              </Grid>
            </Box>
          ) : null
        )}
      </Stack>

      {["ADMIN", "CASHIER"].includes(userType) && <DashboardInventory />}

      <Dialog open={listDialogOpen} onClose={() => setListDialogOpen(false)} fullWidth maxWidth="lg">
        <DialogTitle sx={{ pb: 1.25 }}>{listDialogTitle || "Client List"}</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          {listError ? <Alert severity="error">{listError}</Alert> : null}

          {listLoading ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 5 }}>
              <CircularProgress size={24} />
            </Box>
          ) : listRows.length === 0 ? (
            <Alert severity="info">{listEmptyMessage || "No client found."}</Alert>
          ) : (
            <>
            <Box sx={{ display: { xs: "grid", md: "none" }, gap: 1.25 }}>
              {listRows.map((row) => {
                if (listDialogType === "expense") {
                  return (
                    <Card key={`mobile-${row.rowId || row.invoice || row.name}`} sx={{ borderRadius: 3, border: "1px solid #dbe4ee" }}>
                      <CardContent>
                        <Stack spacing={1}>
                          <Stack direction="row" justifyContent="space-between" spacing={1}>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography sx={{ fontWeight: 800, wordBreak: "break-word" }}>{row.name || "-"}</Typography>
                              <Typography sx={{ color: "#64748b", fontSize: "0.75rem" }}>{row.type || "-"}</Typography>
                            </Box>
                            <Typography sx={{ fontWeight: 900 }}>{formatCurrency(row.amount)}</Typography>
                          </Stack>
                          <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                            Date: {row.logDate || (row.transactionDate ? new Date(row.transactionDate).toLocaleDateString("en-PH") : "-")}
                          </Typography>
                          <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                            Invoice: {row.invoice || "-"} | Docs: {row.docs || "-"}
                          </Typography>
                          <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                            In Charge: {row.inCharge || "-"}
                          </Typography>
                        </Stack>
                      </CardContent>
                    </Card>
                  );
                }

                if (listDialogType === "collection") {
                  return (
                    <Card key={`mobile-${row.rowId || row.receiptNumber || row.reference}`} sx={{ borderRadius: 3, border: "1px solid #dbe4ee" }}>
                      <CardContent>
                        <Stack spacing={1}>
                          <Stack direction="row" justifyContent="space-between" spacing={1}>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography sx={{ fontWeight: 800, wordBreak: "break-word" }}>{row.accountName || "-"}</Typography>
                              <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>{row.clientName || "-"}</Typography>
                            </Box>
                            <Typography sx={{ fontWeight: 900 }}>{formatCurrency(row.amount)}</Typography>
                          </Stack>
                          <Typography sx={{ color: "#64748b", fontSize: "0.75rem" }}>
                            {formatCollectionDate(row.collectionDate, row.transactionDate)}
                          </Typography>
                          <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                            {row.method || "-"} | Ref: {row.reference || "-"}
                          </Typography>
                          <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                            Receipt: {row.receiptNumber || "-"} | Created by: {row.createdBy || "-"}
                          </Typography>
                        </Stack>
                      </CardContent>
                    </Card>
                  );
                }

                return (
                  <Card key={`mobile-${row.clientId || `${row.accountName}-${row.disconnectDate}`}`} sx={{ borderRadius: 3, border: "1px solid #dbe4ee" }}>
                    <CardContent>
                      <Stack spacing={1}>
                        <Stack direction="row" justifyContent="space-between" spacing={1}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography sx={{ fontWeight: 800, wordBreak: "break-word" }}>{row.accountName || "-"}</Typography>
                            <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>{row.clientName || "-"}</Typography>
                          </Box>
                          <Typography sx={{ fontWeight: 900, color: "#b91c1c" }}>{Number(row.daysPastDue || 0)}d</Typography>
                        </Stack>
                        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0.75 }}>
                          <Box>
                            <Typography sx={{ color: "#64748b", fontSize: "0.63rem", fontWeight: 800 }}>DUE DATE</Typography>
                            <Typography sx={{ fontWeight: 800 }}>{row.dueDate || "-"}</Typography>
                          </Box>
                          <Box>
                            <Typography sx={{ color: "#64748b", fontSize: "0.63rem", fontWeight: 800 }}>AMOUNT</Typography>
                            <Typography sx={{ fontWeight: 800 }}>{formatCurrency(row.amountDue)}</Typography>
                          </Box>
                        </Box>
                        <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                          {row.authMode || "-"} | {row.mikrotikPlan || "-"} | Disconnect: {row.disconnectDate || "-"}
                        </Typography>
                        <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                          Contact: {row.contactNumber || "-"}
                        </Typography>
                        <Typography sx={{ color: "#64748b", fontSize: "0.75rem", wordBreak: "break-word" }}>
                          {row.address || "-"}
                        </Typography>
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Box>

            <Box sx={{ display: { xs: "none", md: "block" }, overflowX: "auto" }}>
              {listDialogType === "expense" ? (
                <Table size="small" sx={{ minWidth: 860 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Log Date</TableCell>
                      <TableCell>Name</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Invoice</TableCell>
                      <TableCell>Amount</TableCell>
                      <TableCell>Docs</TableCell>
                      <TableCell>In Charge</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {listRows.map((row) => (
                      <TableRow key={row.rowId || row.invoice || row.name}>
                        <TableCell>
                          {row.logDate || (row.transactionDate ? new Date(row.transactionDate).toLocaleDateString("en-PH") : "-")}
                        </TableCell>
                        <TableCell>{row.name || "-"}</TableCell>
                        <TableCell>{row.type || "-"}</TableCell>
                        <TableCell>{row.invoice || "-"}</TableCell>
                        <TableCell>{formatCurrency(row.amount)}</TableCell>
                        <TableCell>{row.docs || "-"}</TableCell>
                        <TableCell>{row.inCharge || "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : listDialogType === "collection" ? (
                <Table size="small" sx={{ minWidth: 920 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Collection Date</TableCell>
                      <TableCell>Account Name</TableCell>
                      <TableCell>Client Name</TableCell>
                      <TableCell>Method</TableCell>
                      <TableCell>Reference</TableCell>
                      <TableCell>Receipt No.</TableCell>
                      <TableCell>Amount</TableCell>
                      <TableCell>Created By</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {listRows.map((row) => (
                      <TableRow key={row.rowId || row.receiptNumber || row.reference}>
                        <TableCell>{formatCollectionDate(row.collectionDate, row.transactionDate)}</TableCell>
                        <TableCell>{row.accountName || "-"}</TableCell>
                        <TableCell>{row.clientName || "-"}</TableCell>
                        <TableCell>{row.method || "-"}</TableCell>
                        <TableCell>{row.reference || "-"}</TableCell>
                        <TableCell>{row.receiptNumber || "-"}</TableCell>
                        <TableCell>{formatCurrency(row.amount)}</TableCell>
                        <TableCell>{row.createdBy || "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <Table size="small" sx={{ minWidth: 980 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Account Name</TableCell>
                      <TableCell>Client Name</TableCell>
                      <TableCell>Auth</TableCell>
                      <TableCell>MikroTik Plan</TableCell>
                      <TableCell>Due Date</TableCell>
                      <TableCell>Disconnect Date</TableCell>
                      <TableCell>Days Past Due</TableCell>
                      <TableCell>Amount Due</TableCell>
                      <TableCell>Contact</TableCell>
                      <TableCell>Address</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {listRows.map((row) => (
                      <TableRow key={row.clientId || `${row.accountName}-${row.disconnectDate}`}>
                        <TableCell>{row.accountName || "-"}</TableCell>
                        <TableCell>{row.clientName || "-"}</TableCell>
                        <TableCell>{row.authMode || "-"}</TableCell>
                        <TableCell>{row.mikrotikPlan || "-"}</TableCell>
                        <TableCell>{row.dueDate || "-"}</TableCell>
                        <TableCell>{row.disconnectDate || "-"}</TableCell>
                        <TableCell>{Number(row.daysPastDue || 0)}</TableCell>
                        <TableCell>{formatCurrency(row.amountDue)}</TableCell>
                        <TableCell>{row.contactNumber || "-"}</TableCell>
                        <TableCell
                          sx={{
                            maxWidth: 260,
                            whiteSpace: "normal",
                            wordBreak: "break-word"
                          }}
                        >
                          {row.address || "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Box>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
