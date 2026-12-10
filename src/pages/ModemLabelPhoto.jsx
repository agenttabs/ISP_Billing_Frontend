import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  LinearProgress, Stack, TextField, Typography,
} from "@mui/material";
import { normalizeModemMac, readModemLabel } from "../utils/modemLabel";

const emptyDetails = { model: "", serial: "", macAddress: "" };
const ocrAssets = `${(process.env.PUBLIC_URL || "").replace(/\/$/, "")}/modem-ocr`;
const readTimeoutMs = 45_000;

async function prepareStickerPhoto(photo) {
  if (!(photo instanceof Blob) || typeof createImageBitmap !== "function") return photo;

  const bitmap = await createImageBitmap(photo);
  try {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return photo;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export default function ModemLabelPhoto({ onClose, onApply, applyLabel = "Use Label Details", cameraCapture = false }) {
  const [details, setDetails] = useState(null);
  const [reading, setReading] = useState("");
  const [message, setMessage] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const active = useRef(true);
  const cancelRead = useRef(null);
  const input = useRef(null);
  const cameraInput = useRef(null);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      cancelRead.current?.();
    };
  }, []);

  const readPhoto = async (photo) => {
    if (!photo || cancelRead.current) return;

    setCameraOpen(false);
    setCameraError("");
    setReading("Loading sticker reader…");
    setDetails(null);
    setMessage("");
    let worker;
    let stopped = false;
    let rejectRead;
    const interruption = new Promise((_, reject) => { rejectRead = reject; });
    cancelRead.current = () => rejectRead(new Error("Sticker reading cancelled."));
    const timer = setTimeout(() => rejectRead(new Error("Sticker reading timed out. Retake a close-up photo or enter the label details.")), readTimeoutMs);

    const recognize = async () => {
      const { createWorker, PSM } = await import("tesseract.js");
      const image = await prepareStickerPhoto(photo);
      if (stopped) return null;

      worker = await createWorker("eng", 1, {
        workerPath: `${ocrAssets}/worker.min.js`,
        corePath: ocrAssets,
        langPath: ocrAssets,
        workerBlobURL: false,
        errorHandler: () => rejectRead(new Error("Billing could not load the sticker reader. Retake the photo or enter the label details."))
      });
      if (stopped) {
        await worker.terminate();
        return null;
      }

      setReading("Reading sticker…");
      return readModemLabel(worker, PSM, image);
    };

    try {
      const values = await Promise.race([recognize(), interruption]);
      if (!values || !active.current) return;
      setDetails(values);
      if (!values.serial || !values.macAddress) {
        setMessage("Some details could not be read. Retake the photo or enter the missing values.");
      }
    } catch (error) {
      if (active.current) {
        setDetails(emptyDetails);
        setMessage(error instanceof Error && /^Sticker reading timed out|^Billing could not load/.test(error.message)
          ? error.message
          : "Could not read the photo. Try a clear JPG or PNG, or enter the label details.");
      }
    } finally {
      stopped = true;
      clearTimeout(timer);
      cancelRead.current = null;
      worker?.terminate().catch(() => {});
      if (active.current) setReading("");
    }
  };

  const readFile = (event) => {
    const photo = event.target.files?.[0];
    event.target.value = "";
    readPhoto(photo);
  };

  const openCamera = () => {
    if (!cameraError && window.isSecureContext && navigator.mediaDevices?.getUserMedia) {
      setCameraOpen(true);
    } else {
      cameraInput.current?.click();
    }
  };

  const handleCameraError = useCallback((error) => {
    setCameraOpen(false);
    setCameraError(error);
  }, []);

  const updateDetail = (name) => (event) => {
    const value = event.target.value;
    setDetails((current) => ({ ...current, [name]: value }));
  };

  const mac = normalizeModemMac(details?.macAddress || "");
  const invalidMac = Boolean(details?.macAddress.trim() && !mac);
  const isReading = Boolean(reading);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="modem-photo-title">
      <DialogTitle id="modem-photo-title">Read Modem Photo</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography>Take a clear photo of the whole modem sticker, including the printed S/N and MAC.</Typography>
          <input type="file" accept="image/*" capture={cameraCapture ? undefined : "environment"} hidden ref={input}
            aria-label="Modem sticker photo" onChange={readFile} />
          {cameraCapture && (
            <input type="file" accept="image/*" capture="environment" hidden ref={cameraInput}
              aria-label="Capture modem sticker" onChange={readFile} />
          )}
          {cameraOpen ? (
            <StickerCamera onCapture={readPhoto} onClose={() => setCameraOpen(false)} onError={handleCameraError} />
          ) : (
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              {cameraCapture && (
                <Button type="button" variant="outlined" onClick={openCamera} disabled={isReading}>
                  {details ? "Retake Photo" : "Use Camera"}
                </Button>
              )}
              <Button type="button" variant="outlined" onClick={() => input.current?.click()} disabled={isReading}>
                {cameraCapture ? "Choose Photo" : details ? "Take Another Photo" : "Take or Choose Photo"}
              </Button>
            </Stack>
          )}
          {cameraError && <Alert severity="warning">{cameraError}</Alert>}
          {isReading && (
            <Stack spacing={1} role="status">
              <Typography variant="body2">{reading}</Typography>
              <LinearProgress />
            </Stack>
          )}
          {message && <Alert severity="warning">{message}</Alert>}
          {details && !cameraOpen && (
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
        <Button variant="contained" disabled={cameraOpen || isReading || !details?.serial.trim() || invalidMac}
          onClick={() => onApply({ model: details.model.trim(), serial: details.serial.trim(), macAddress: mac })}>
          {applyLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function StickerCamera({ onCapture, onClose, onError }) {
  const video = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stream;
    let closed = false;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        });
        if (closed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
      } catch {
        if (!closed) onError("Billing could not open the camera preview. Use your device camera or choose a photo.");
      }
    };

    startCamera();
    return () => {
      closed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onError]);

  const capture = () => {
    const frame = video.current;
    if (!frame?.videoWidth || !frame.videoHeight) return;
    const photo = document.createElement("canvas");
    photo.width = frame.videoWidth;
    photo.height = frame.videoHeight;
    try {
      const context = photo.getContext("2d");
      if (!context) throw new Error("Could not prepare the camera frame.");
      context.drawImage(frame, 0, 0);
      onCapture(photo);
    } catch {
      setError("Could not take the photo. Try again or choose a photo.");
    }
  };

  return (
    <Stack spacing={1}>
      <Box component="video" ref={video} muted autoPlay playsInline aria-label="Modem sticker camera preview"
        onLoadedData={() => setReady(true)}
        sx={{ width: "100%", maxHeight: "48vh", objectFit: "contain", borderRadius: 1, bgcolor: "black" }} />
      {!ready && <Typography variant="body2" role="status">Opening camera…</Typography>}
      {error && <Alert severity="warning">{error}</Alert>}
      <Stack direction="row" spacing={1}>
        <Button variant="contained" disabled={!ready} onClick={capture}>Take Photo</Button>
        <Button onClick={onClose}>Close Camera</Button>
      </Stack>
    </Stack>
  );
}
