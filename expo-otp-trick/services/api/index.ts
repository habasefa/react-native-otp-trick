import API_ROUTE from "@/constants/API_ROUTE";
import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

// --- Axios Instance Creation ---
const client = axios.create({
  baseURL: API_ROUTE.BASE_URL,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: 15000,
});

export const setHeaderToken = (token: string) => {
  client.defaults.headers.common.Authorization = `Bearer ${token}`;
};

export const removeHeaderToken = () => {
  delete client.defaults.headers.common.Authorization;
};

// --- Request Interceptor ---
client.interceptors.request.use(
  async (
    config: InternalAxiosRequestConfig
  ): Promise<InternalAxiosRequestConfig> => {
    // Log request details
    console.log("[AXIOS][REQUEST]", {
      method: config.method,
      url: `${config.baseURL ?? ""}${config.url ?? ""}`,
    });

    return config;
  },
  (error: any): Promise<never> => {
    console.error("Request Setup Error:", error);
    return Promise.reject(error);
  }
);

// --- Response Interceptor ---
client.interceptors.response.use(
  (response: any): any => {
    // Log response details
    console.log("[AXIOS][RESPONSE]", {
      url: `${response.config.baseURL ?? ""}${response.config.url ?? ""}`,
      status: response.status,
    });
    return response;
  },
  (error: AxiosError): Promise<never> => {
    // Log error details
    if (error.config) {
      console.error("[AXIOS][ERROR]", {
        url: `${error.config.baseURL ?? ""}${error.config.url ?? ""}`,
        method: error.config.method,
        message: error.message,
        status: error.response?.status,
      });
    } else {
      console.error("[AXIOS][ERROR-NOCONFIG]", error);
    }

    return Promise.reject(error);
  }
);

export default client;

