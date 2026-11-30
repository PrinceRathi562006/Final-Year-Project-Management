import axios from "axios";

export const axiosInstance = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV
      ? "http://localhost:4000/api/v1"
      : "https://final-year-project-management-jm2a.onrender.com/api/v1"),
  withCredentials: true,
});

axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = String(error.config?.url || "");
    const isPublicAuthRequest = requestUrl.includes("/auth/login")
      || requestUrl.includes("/auth/me")
      || requestUrl.includes("/auth/password/forgot")
      || requestUrl.includes("/auth/password/reset");
    if (error.response?.status === 401 && !isPublicAuthRequest && typeof window !== "undefined") {
      window.dispatchEvent(new Event("auth:expired"));
    }
    return Promise.reject(error);
  },
);
