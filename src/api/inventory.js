import API from "./api";

const timeout = 15000;

export const inventory = {
  get: (path, options) => API.get(path, { timeout, ...options }),
  post: (path, data, options) => API.post(path, data, { timeout, ...options }),
  patch: (path, data) => API.patch(path, data, { timeout }),
  delete: (path, options) => API.delete(path, { timeout, ...options })
};

export const saveClientModemSelection = (clientId, selection) => {
  const id = encodeURIComponent(clientId);
  const { serial, olt, previousSerial } = selection;
  return olt?.port && !selection.pending
    ? inventory.post(`/olt-lookup/client/${id}`, {
      serial, oltPort: olt.port, ...(previousSerial && { previousSerial })
    }, { timeout: 120000 })
    : inventory.post(`/inventory/modems/client/${id}`, { serial, ...(previousSerial && { previousSerial }) });
};

export const inventoryError = (error, fallback) => {
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return error.config?.method === "get"
      ? "Inventory took too long to respond. Try loading it again."
      : "Inventory took too long to respond. Refresh to check whether the change was saved.";
  }
  return error.response?.data?.error || fallback;
};

export const inventoryRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
