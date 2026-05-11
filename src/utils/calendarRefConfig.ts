export const CALENDAR_REF_MAP: Record<string, string[]> = {
  parent_id: ["Accounts", "Leads", "Vendors", "Employees"],
  contact_id: ["Contacts"],
  account_id: ["Accounts"],
  link: ["Accounts", "Contacts"],
  process: ["ServiceContracts", "Project", "Potentials"],
  subprocess: [
    "ProjectMilestone",
    "Project",
    "HelpDesk",
    "Invoice",
    "Quotes",
    "SalesOrder",
    "PurchaseOrder",
  ],
  subprocess_sl: ["ProjectTask"],
  followup: ["Calendar"],
  linkextend: ["Contacts"],
};

export const NO_QUICK_CREATE_FIELDS = [
  "subprocess",
  "followup",
  "link",
  "linkextend",
];