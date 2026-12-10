import React, { useEffect, useRef, useState } from "react";
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  LinearProgress, Stack, TextField, Typography,
} from "@mui/material";
import { normalizeModemMac, readModemLabel } from "../utils/modemLabel";

const emptyDetails = { model: "", serial: "", macAddress: "" };

export default function ModemLabelPhoto({ onClose, onApply, applyLabel = "Use Label Details" }) {
  const [details, setDetails] = useState(null);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef(true);
  const input = useRef(null);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const readPhoto = async (event) => {
    const photo = event.target.files?.[0];
    event.target.value = "";
    if (!photo || reading) return;

    setReading(true);
    setDetails(null);
    setMessage("");
    let worker;
    try {
      const { createWorker, PSM } = await import("tesseract.js");
      if (!active.current) return;

      // Tesseract v5 reports some initialization failures through errorHandler.
      worker = await new Promise((resolve, reject) => {
        createWorker("eng", 1, { errorHandler: reject }).then(resolve, reject);
      });
      if (!active.current) return;

      const values = await readModemLabel(worker, PSM, photo);
      if (!active.current) return;
      setDetails(values);
      if (!values.serial || !values.macAddress) {
        setMessage("Some details could not be read. Retake the photo or enter the missing values.");
      }
    } catch {
      if (active.current) {
        setDetails(emptyDetails);
        setMessage("Could not read the photo. Try a clear JPG or PNG, or enter the label details.");
      }
    } finally {
      await worker?.terminate().catch(() => {});
      if (active.current) setReading(false);
    }
  };

  const updateDetail = (name) => (event) => {
    const value = event.target.value;
    setDetails((current) => ({ ...current, [name]: value }));
  };

  const mac = normalizeModemMac(details?.macAddress || "");
  const invalidMac = Boolean(details?.macAddress.trim() && !mac);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="modem-photo-title">
      <DialogTitle id="modem-photo-title">Read Modem Photo</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography>Take a clear photo of the whole modem sticker, including the printed S/N and MAC.</Typography>
          <input type="file" accept="image/*" capture="environment" hidden ref={input}
            aria-label="Modem sticker photo" onChange={readPhoto} />
          <Button type="button" variant="outlined" onClick={() => input.current?.click()}
            disabled={reading} sx={{ alignSelf: "flex-start" }}>
            {details ? "Take Another Photo" : "Take or Choose Photo"}
          </Button>
          {reading && (
            <Stack spacing={1} role="status">
              <Typography variant="body2">Reading sticker…</Typography>
              <LinearProgress />
            </Stack>
          )}
          {message && <Alert severity="warning">{message}</Alert>}
          {details && (
            <>
              <Typography variant="body2">Check the details against the sticker before using them.</Typography>
              <TextField label="Model from photo" value={details.model} size="small" onChange={updateDetail("model")}
                inputProps={{ maxLength: 100 }} />
              <TextField label="Serial number from photo" value={details.serial} size="small" required
                onChange={updateDetail("serial")} inputProps={{ maxLength: 128 }} />
              <TextField label="MAC address from photo" value={details.macAddress} size="small"
                onChange={updateDetail("macAddress")} error={invalidMac} inputProps={{ maxLength: 17 }}
                helperText={invalidMac ? "Enter a valid 12-digit hexadecimal MAC address." : undefined} />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={reading || !details?.serial.trim() || invalidMac}
          onClick={() => onApply({ model: details.model.trim(), serial: details.serial.trim(), macAddress: mac })}>
          {applyLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
