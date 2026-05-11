// src/services/dashboardApi.ts
import API from "./api";

export const getDashboard = async () => {
  const response = await API.get("/Home/Dashboard");
  return response.data;
};

export const getMenu = async () => {
  const res = await API.get("/Menu");
  return res.data;
};