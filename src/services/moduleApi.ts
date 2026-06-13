// src/services/moduleApi.ts
import API from "./api";
import { decodeHtml } from "../utils/htmlDecode";

const normalizeModule = (module: string): string => {
  const map: Record<string, string> = {
    Activities: "Events",
  };
  return map[module] || module;
};

const extractRecordLabel = (record: any, id: string): string => {
  if (!record) return id;
  if (record.vendorname && record.vendorname !== "No label") return record.vendorname;
  if (record.accountname && record.accountname !== "No label") return record.accountname;
  if (record.productname && record.productname !== "No label") return record.productname;
  if (record.potentialname && record.potentialname !== "No label") return record.potentialname;
  if (record.campaignname && record.campaignname !== "No label") return record.campaignname;
  if (record.subject && record.subject !== "No label") return record.subject;
  if (record.title && record.title !== "No label") return record.title;
  if (record.firstname || record.lastname)
    return `${record.firstname || ""} ${record.lastname || ""}`.trim();
  if (record.name && record.name !== "No label") return record.name;
  if (record.recordLabel && record.recordLabel !== "No label" && record.recordLabel.trim())
    return record.recordLabel;
  if (record.label && record.label !== "No label" && record.label.trim())
    return record.label;
  const skip = new Set(["id", "crmid", "label", "recordLabel", "modifiedtime", "createdtime"]);
  for (const key of Object.keys(record)) {
    if (skip.has(key)) continue;
    const val = record[key];
    if (typeof val === "string" && val.trim() && val !== "No label") return val;
  }
  return id;
};

const decodeObject = (obj: any): any => {
  if (!obj) return obj;
  if (typeof obj === "string") return decodeHtml(obj);
  if (Array.isArray(obj)) return obj.map(decodeObject);
  if (typeof obj === "object") {
    const newObj: any = {};
    Object.keys(obj).forEach((key) => { newObj[key] = decodeObject(obj[key]); });
    return newObj;
  }
  return obj;
};

// ─────────────────────────────────────────────
// STATIC FRENCH LABELS
// ─────────────────────────────────────────────
export const MODULE_LABELS_FR: Record<string, string> = {
  Accounts: "Comptes",
  Contacts: "Contacts",
  Leads: "Prospects",
  Potentials: "Opportunités",
  HelpDesk: "Tickets support",
  ModComments: "Commentaires",
  FaqCategories: "Catégories FAQ",
  Faq: "FAQ",
  Project: "Projets",
  ProjectTask: "Tâches de projet",
  ProjectMilestone: "Jalons de projet",
  Calendar: "Agenda",
  Events: "Événements",
  Tasks: "Tâches",
  Products: "Produits",
  Services: "Services",
  PriceBooks: "Tarifs",
  Vendors: "Fournisseurs",
  PurchaseOrder: "Bons de commande",
  SalesOrder: "Commandes ventes",
  Quotes: "Devis",
  Invoice: "Factures",
  ServiceContracts: "Contrats de service",
  Assets: "Actifs",
  Campaigns: "Campagnes",
  Users: "Utilisateurs",
  Documents: "Documents",
  Emails: "E-mails",
  Reports: "Rapports",
  Dashboard: "Tableau de bord",
  SMSNotifier: "SMS",
  Currency: "Devises",
  Groups: "Groupes",
  Roles: "Rôles",
};

// ─────────────────────────────────────────────
// DYNAMIC CACHE
// ─────────────────────────────────────────────
const MODULE_LABELS_CACHE: Record<string, string> = {};
const listeners: Set<() => void> = new Set();

export const subscribeToLabels = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const setModuleLabel = (module: string, label: string): void => {
  if (!module || !label) return;
  MODULE_LABELS_CACHE[module] = label;
  MODULE_LABELS_CACHE[normalizeModule(module)] = label;
  listeners.forEach((fn) => fn());
};

export const getModuleLabelFr = (module: string): string => {
  if (!module) return "";
  const normalized = normalizeModule(module);
  return (
    MODULE_LABELS_CACHE[module] ||
    MODULE_LABELS_CACHE[normalized] ||
    MODULE_LABELS_FR[module] ||
    MODULE_LABELS_FR[normalized] ||
    module
  );
};

export const getModuleLabel = async (module: string): Promise<string> => {
  const frLabel = getModuleLabelFr(module);
  if (frLabel !== module) {
    setModuleLabel(module, frLabel);
    return frLabel;
  }

  const normalizedModule = normalizeModule(module);
  if (MODULE_LABELS_CACHE[normalizedModule]) return MODULE_LABELS_CACHE[normalizedModule];

  try {
    const res = await API.get(`/${normalizedModule}/Fields`);
    const label = res?.data?.result?.label || res?.data?.result?.name || normalizedModule;
    setModuleLabel(module, label);
    return label;
  } catch (err) {
    console.log("getModuleLabel error", err);
    return normalizedModule;
  }
};

export const preloadModuleLabels = async (modules: string[]): Promise<void> => {
  await Promise.all(modules.map((m) => getModuleLabel(m)));
};

/* ---------- GET FIELDS ---------- */
export const getModuleFields = async (module: string) => {
  const normalizedModule = module === "Calendar" ? "Calendar" : normalizeModule(module);
  console.log("FIELDS MODULE:", module, "→", normalizedModule);

  const res = await API.get(`/${normalizedModule}/Fields`);

  const apiLabel = res?.data?.result?.label || res?.data?.result?.name;
  if (apiLabel) setModuleLabel(module, apiLabel);

  const rawFields = res?.data?.result?.fields
    ? Object.values(res.data.result.fields)
    : [];

  const COMPUTED_FIELDS = new Set([
    "response_range_time", "solution_range_time",
    "idle_range_time", "closing_range_time",
    "sum_time", "sum_time_subordinate",
    "response_datetime", "solution_datetime",
    "idle_datetime", "closing_datetime",
    "shownerid", "from_portal", "was_read",
    "parentid", "created_user_id", "ticket_no",
  ]);

  return rawFields.filter((f: any) => {
    if (!f.name || !f.label) return false;
    if (["id", "createdtime", "modifiedtime", "modifiedby"].includes(f.name)) return false;
    if (f.displaytype === 2 || f.displaytype === 3) return false;
    if (f.readonly === "1" || f.editable === false) return false;
    if (f.type === "autogenerated") return false;
    if (COMPUTED_FIELDS.has(f.name)) return false;
    return true;
  });
};

/* ---------- LIST RECORDS ---------- */
export const getModuleRecords = async (
  module: string,
  offset: number = 0,
  limit: number = 200
) => {
  const normalizedModule = module === "Calendar" ? "Calendar" : normalizeModule(module);
  const res = await API.get(`/${normalizedModule}/RecordsList`, {
    params: { offset, limit },
    headers: { "x-row-limit": limit },
  });
  return decodeObject(res.data);
};

/* ---------- CREATE ---------- */
export const createRecord = async (module: string, data: any) => {
  const normalizedModule = normalizeModule(module);

  if (module === "Calendar" || module === "Events") {
    const payload = { ...data };
    if (payload.date_start && payload.time_start)
      payload.date_start = `${payload.date_start} ${payload.time_start}`;
    if (payload.due_date && payload.time_end)
      payload.due_date = `${payload.due_date} ${payload.time_end}`;
    delete payload.time_start;
    delete payload.time_end;
    console.log("CALENDAR PAYLOAD:", payload);
    const res = await API.post(`/${normalizedModule}/Record`, payload);
    return res.data;
  }

  // Si famma image a uploader → multipart/form-data
  const hasImage = data?.imagename?.uri;

  if (hasImage) {
    const formData = new FormData();
    Object.keys(data).forEach((key) => {
      const value = data[key];
      if (value === "" || value === null || value === undefined) return;
      if (key === "imagename" && value?.uri) {
        formData.append("imagename", {
          uri: value.uri,
          name: value.name || "photo.jpg",
          type: value.type || "image/jpeg",
        } as any);
      } else {
        formData.append(key, String(value));
      }
    });
    const res = await API.post(`/${normalizedModule}/Record`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  }

  // Cas normal (sans image) → JSON, seul format accepté par l'API pour POST /Record
  const payload: any = {};
  Object.keys(data).forEach((key) => {
    const value = data[key];
    if (value === "" || value === null || value === undefined) return;
    payload[key] = value;
  });

  const res = await API.post(`/${normalizedModule}/Record`, payload);
  return res.data;
};

/* ---------- UPDATE ---------- */
export const updateRecord = async (module: string, id: string, data: any) => {
  const normalizedModule = normalizeModule(module);
  const hasImage = data?.imagename?.uri;

  if (hasImage) {
    const formData = new FormData();
    formData.append("id", `${normalizedModule} x ${id}`);
    Object.keys(data).forEach((key) => {
      const value = data[key];
      if (value === null || value === undefined || key.endsWith("_label")) return;
      if (key === "imagename" && value?.uri) {
        formData.append("imagename", {
          uri: value.uri,
          name: value.name || "photo.jpg",
          type: value.type || "image/jpeg",
        } as any);
      } else {
        formData.append(key, String(value));
      }
    });
    const res = await API.put(`/${normalizedModule}/Record/${id}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  } else {
    const payload: any = { id: `${normalizedModule} x ${id}` };
    Object.keys(data).forEach((key) => {
      const value = data[key];
      if (value === null || value === undefined || key.endsWith("_label") || key === "imagename") return;
      payload[key] = value;
    });
    const res = await API.put(`/${normalizedModule}/Record/${id}`, payload);
    return res.data;
  }
};

/* ---------- SEARCH REFERENCE ---------- */
export const searchReference = async (
  module: string,
  search: string,
  offset: number = 0,
  limit: number = 50
) => {
  const normalizedModule = normalizeModule(module);
  try {
    const res = await API.get(`/${normalizedModule}/RecordsList`, {
      params: { search_value: search, limit, offset },
      headers: { "x-row-limit": String(limit), "x-row-offset": String(offset) },
    });
    const records = res.data?.result?.records || {};
    const items = Object.keys(records).map((id) => ({
      id,
      label: decodeHtml(extractRecordLabel(records[id], id)),
    }));
    const total = res.data?.result?.total ?? null;
    const hasMore = total !== null
      ? offset + items.length < Number(total)
      : items.length === limit;
    return { items, hasMore };
  } catch (err) {
    console.log("search ref error", err);
    return { items: [], hasMore: false };
  }
};

/* ---------- DELETE ---------- */
export const deleteRecord = async (module: string, id: string) => {
  const normalizedModule = normalizeModule(module);
  const res = await API.delete(`/${normalizedModule}/Record/${id}`);
  return res.data;
};

/* ---------- DETAILS ---------- */
export const getRecordDetails = async (module: string, id: string) => {
  const normalizedModule = normalizeModule(module);
  const res = await API.get(`/${normalizedModule}/Record/${id}`);
  return decodeObject(res.data?.result);
};