// src/services/clientApi.ts
import API from "./api";

export const getClients = async (offset = 0) => {
  try {
    const response = await API.get(
      `/Accounts/RecordsList?offset=${offset}`,
      { headers: { "x-row-limit": 200 } }
    );
    return response.data;
  } catch (error: any) {
    console.log("API ERROR:", error?.response?.data || error.message);
    throw error;
  }
};

export const addClient = async (clientData: any) => {
  try {
    const response = await API.post("/Accounts/Record", {
      accountname:    clientData.name,
      email1:         clientData.email,
      phone:          clientData.phone,
      bill_street:    clientData.address,
      account_status: "Active",
    });
    console.log("ADD CLIENT RESPONSE =>", response.data);
    return response.data;
  } catch (error: any) {
    console.log("ADD CLIENT ERROR:", error?.response?.data || error.message);
    throw error;
  }
};

export const updateClient = async (id: number, data: any) => {
  return API.put(`/Accounts/Record/${id}`, data);
};

export const deleteClient = async (id: number) => {
  return API.delete(`/Accounts/Record/${id}`);
};