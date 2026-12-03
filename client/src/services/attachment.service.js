import { api } from "./httpClient";
import { getToken } from "./session";

let downloads = new Map();
let downloadsOwner = null;

const cachedDownloads = () => {
  const token = getToken();

  if (token !== downloadsOwner) {
    downloads = new Map();
    downloadsOwner = token;
  }

  return downloads;
};

export const attachmentService = {
  download: (attachmentId) => {
    const cache = cachedDownloads();

    if (!cache.has(attachmentId)) {
      const request = api.getBlob(`/attachments/${attachmentId}`);

      request.catch(() => cache.delete(attachmentId));
      cache.set(attachmentId, request);
    }

    return cache.get(attachmentId);
  }
};
