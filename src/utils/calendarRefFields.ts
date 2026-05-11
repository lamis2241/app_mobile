// utils/calendarRefFields.ts
export const CALENDAR_REF_FIELDS: Record<string, string[]> = {
  parent_id: ["Accounts", "Vendors"],
  contact_id: ["Contacts"],
  account_id: ["Accounts"],
  projectid: ["Project"],
  assigned_user_id: ["Users"],
  product_id: ["Products"],
  serviceid: ["Services"],
  potential_id: ["Potentials"],
  campaignid: ["Campaigns"],
  vendor_id: ["Vendors"],
};

export const KNOWN_REF_FIELD_NAMES = Object.keys(CALENDAR_REF_FIELDS);