/**
 * Axios API client — all requests go through this instance.
 * JWT token is read from localStorage and sent as Bearer.
 */
import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL + "/api",
});

// Attach token to every request
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// Redirect to /login on 401
api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401 && typeof window !== "undefined") {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export default api;

// ── Typed API helpers ─────────────────────────────────────────────────────────

export const authApi = {
  signIn: (email: string, password: string) =>
    api.post<{ access_token: string }>("/auth/signin", { email, password }),
  signUp: (email: string, password: string, full_name: string, role: string) =>
    api.post("/auth/signup", { email, password, full_name, role }),
  me: () => api.get("/auth/me"),
};

export const catalogueApi = {
  list: (params?: Record<string, unknown>) => api.get("/catalogue", { params }),
  get: (id: string) => api.get(`/catalogue/${id}`),
  create: (data: { title: string; category: string; code: string }) =>
    api.post("/catalogue", data),
  update: (id: string, data: Partial<{ title: string; category: string; code: string }>) =>
    api.put(`/catalogue/${id}`, data),
  archive: (id: string) => api.post(`/catalogue/${id}/archive`),
  restore: (id: string) => api.post(`/catalogue/${id}/restore`),
  getCustodians: (id: string) => api.get(`/catalogue/${id}/custodians`),
  assignCustodian: (itemId: string, librarian_id: string) =>
    api.post(`/catalogue/${itemId}/custodians`, { librarian_id }),
  removeCustodian: (itemId: string, librarianId: string) =>
    api.delete(`/catalogue/${itemId}/custodians/${librarianId}`),
};

export const loansApi = {
  list: (params?: Record<string, unknown>) => api.get("/loans", { params }),
  get: (id: string) => api.get(`/loans/${id}`),
  byItem: (itemId: string) => api.get(`/loans/by-item/${itemId}`),
  create: (data: { item_id: string; borrower_id?: string }) =>
    api.post("/loans", data),
  issue: (id: string, data: { due_date: string; note?: string }) =>
    api.post(`/loans/${id}/issue`, data),
  return: (id: string, data?: { note?: string }) =>
    api.post(`/loans/${id}/return`, data || {}),
  lost: (id: string, data?: { note?: string }) =>
    api.post(`/loans/${id}/lost`, data || {}),
};

export const dashboardApi = {
  get: () => api.get("/dashboard"),
};

export const alertsApi = {
  list: () => api.get("/alerts"),
  count: () => api.get("/alerts/count"),
  dismiss: (loanId: string) => api.post(`/alerts/${loanId}/dismiss`),
};

export const bulkApi = {
  import: (formData: FormData) =>
    api.post("/bulk/import", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    }),
  bulkReturn: (loan_ids: string[], note?: string) =>
    api.post("/bulk/return", { loan_ids, note }),
  export: () =>
    api.get("/bulk/export", { responseType: "blob" }),
};

export const custodiansApi = {
  mine: () => api.get("/custodians/mine"),
};
