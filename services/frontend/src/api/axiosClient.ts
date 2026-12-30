import axios, { AxiosError } from "axios";
import type { ApiErrorPayload } from "../types/health";

const rawBaseURL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");
export const API_BASE_URL = rawBaseURL.endsWith("/api/v1") ? rawBaseURL : `${rawBaseURL}/api/v1`;

export const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
  },
});

axiosClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorPayload>) => {
    const apiMessage = error.response?.data?.error?.message;
    if (apiMessage) {
      error.message = apiMessage;
    }
    return Promise.reject(error);
  },
);
