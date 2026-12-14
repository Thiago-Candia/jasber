import { api } from "./httpClient";

export const HAS_MORE_HEADER = "X-Has-More";

const queryOf = ({ before, limit } = {}) => {
  const params = new URLSearchParams();

  if (before != null) params.set("before", String(before));
  if (limit != null) params.set("limit", String(limit));

  const query = params.toString();
  return query ? `?${query}` : "";
};

export const fetchMessagePage = async (path, cursor) => {
  const { data, headers } = await api.get(`${path}${queryOf(cursor)}`, { withHeaders: true });

  return {
    messages: Array.isArray(data) ? data : [],
    hasMore: headers.get(HAS_MORE_HEADER) === "true"
  };
};
