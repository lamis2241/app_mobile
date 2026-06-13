// src/screens/DynamicAddScreen.tsx
import React, { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Image,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import DateTimePicker from "@react-native-community/datetimepicker";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getModuleFields, createRecord, searchReference, getModuleLabelFr } from "../services/moduleApi";
import { getUsersList } from "../services/userApi";
import { uploadImage as uploadImageService } from "../services/imageApi";
import { getFieldComponent, uitypeIs } from "../utils/fieldsMapper";
import { useModuleLabel } from "../hooks/useModuleLabel";

type Props = {
  navigation: any;
  route: any;
};

function getRefModules(field: any): string[] {
  const map: Record<string, string[]> = {
    parent_id: ["Accounts", "Vendors"],
    contact_id: ["Contacts"],
    contactid: ["Contacts"],
    account_id: ["Accounts"],
    accountname: ["Accounts", "Vendors"],
    organization_id: ["Accounts", "Vendors"],
    projectid: ["Project"],
    project_id: ["Project"],
    projecttaskid: ["ProjectTask"],
    projectmilestoneid: ["ProjectMilestone"],
    assigned_user_id: ["Users"],
    smownerid: ["Users"],
    modifiedby: ["Users"],
    created_user_id: ["Users"],
    leadid: ["Leads"],
    product_id: ["Products"],
    productid: ["Products"],
    serviceid: ["Services"],
    pssold_id: ["Services"],
    ticketid: ["HelpDesk"],
    parent_ticket_id: ["HelpDesk"],
    parentid: ["HelpDesk"],
    potential_id: ["Potentials"],
    potentialid: ["Potentials"],
    campaignid: ["Campaigns"],
    vendor_id: ["Vendors"],
    vendorid: ["Vendors"],
    salesorderid: ["SalesOrder"],
    purchaseorderid: ["PurchaseOrder"],
    quoteid: ["Quotes"],
    invoiceid: ["Invoice"],
    servicecontractsid: ["ServiceContracts"],
    assetid: ["Assets"],
    pricebookid: ["PriceBooks"],
  };

  if (map[field.name]) return map[field.name];
  if (Array.isArray(field.refersTo) && field.refersTo.length > 0) {
    const filtered = field.refersTo.filter((m: string) => m !== "Users");
    if (filtered.length > 0) return filtered;
  }
  if (typeof field.refersTo === "string" && field.refersTo !== "Users")
    return [field.refersTo];
  return [];
}

function extractLabel(r: any): string {
  if (!r) return "";
  const invalid = ["No label", "no label", "", null, undefined];
  if (r.vendorname && !invalid.includes(r.vendorname)) return r.vendorname;
  if (r.accountname && !invalid.includes(r.accountname)) return r.accountname;
  if (r.productname && !invalid.includes(r.productname)) return r.productname;
  if (r.potentialname && !invalid.includes(r.potentialname)) return r.potentialname;
  if (r.campaignname && !invalid.includes(r.campaignname)) return r.campaignname;
  if (r.firstname || r.lastname)
    return `${r.firstname || ""} ${r.lastname || ""}`.trim();
  if (r.subject && !invalid.includes(r.subject)) return r.subject;
  if (r.title && !invalid.includes(r.title)) return r.title;
  if (r.projectname && !invalid.includes(r.projectname)) return r.projectname;
  if (r.name && !invalid.includes(r.name)) return r.name;
  if (r.recordLabel && !invalid.includes(r.recordLabel)) return r.recordLabel;
  if (r.label && !invalid.includes(r.label)) return r.label;
  const skip = new Set(["id", "crmid", "label", "recordLabel", "modifiedtime", "createdtime"]);
  for (const key of Object.keys(r)) {
    if (skip.has(key)) continue;
    const val = r[key];
    if (typeof val === "string" && val.trim() && !invalid.includes(val)) return val;
  }
  return r.id || "";
}

// ─────────────────────────────────────────────
// REFERENCE FIELD
// ─────────────────────────────────────────────
type ReferenceFieldProps = {
  field: any;
  value: string;
  valueLabel: string;
  onSelect: (id: string, label: string) => void;
  onQuickCreate: (module: string) => void;
  styleVariant?: "main" | "modal";
};

function ReferenceField({
  field,
  value,
  valueLabel,
  onSelect,
  onQuickCreate,
  styleVariant = "main",
}: ReferenceFieldProps) {
  const s = styleVariant === "modal" ? refModalStyles : refStyles;
  const modules = getRefModules(field);
  const multiModule = modules.length > 1;

  const [isOpen, setIsOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState(modules[0] || "");
  const [showModuleDropdown, setShowModuleDropdown] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loadingRef, setLoadingRef] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const LIMIT = 100;

  // French labels for ref modules — computed synchronously from mapping
  const moduleLabels: Record<string, string> = Object.fromEntries(
    modules.map((mod) => [mod, getModuleLabelFr(mod)])
  );

  const doSearchApi = async (text: string, mod?: string) => {
    const targetModule = mod || selectedModule;
    if (!targetModule) return;
    offsetRef.current = 0;
    setResults([]);
    setHasMore(true);
    try {
      setLoadingRef(true);
      const res = await searchReference(targetModule, text.length ? `%${text}%` : "%", 0, LIMIT);
      const newResults = (res.items || []).filter(
        (item: any) => item.label && item.label !== "No label" && item.label !== item.id
      );
      setResults(newResults);
      offsetRef.current = newResults.length;
      if (res.hasMore !== undefined) {
        setHasMore(res.hasMore === true);
      } else {
        setHasMore(newResults.length === LIMIT);
      }
    } catch (err) {
      console.log("ReferenceField search error", err);
    } finally {
      setLoadingRef(false);
    }
  };

  const doSearch = (text: string, mod?: string) => {
    setSearch(text);
    doSearchApi(text, mod);
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    const currentOffset = offsetRef.current;
    try {
      setLoadingMore(true);
      const res = await searchReference(
        selectedModule,
        search.length ? `%${search}%` : "%",
        currentOffset,
        LIMIT
      );
      const newResults = (res.items || []).filter(
        (item: any) => item.label && item.label !== "No label" && item.label !== item.id
      );
      if (newResults.length === 0) { setHasMore(false); return; }
      let fresh: any[] = [];
      setResults((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        fresh = newResults.filter((r: any) => !existingIds.has(r.id));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      if (fresh.length === 0) { setHasMore(false); return; }
      offsetRef.current = currentOffset + newResults.length;
      setHasMore(res.hasMore === true);
    } catch (err) {
      console.log("loadMore error", err);
    } finally {
      setLoadingMore(false);
    }
  };

  const switchModule = (mod: string) => {
    setSelectedModule(mod);
    setShowModuleDropdown(false);
    offsetRef.current = 0;
    doSearch("", mod);
  };

  const openPanel = () => {
    setIsOpen(true);
    offsetRef.current = 0;
    doSearch("");
  };

  const closeAll = () => {
    setIsOpen(false);
    setShowModuleDropdown(false);
    setSearch("");
    setResults([]);
    offsetRef.current = 0;
    setHasMore(true);
  };

  return (
    <View style={s.container}>
      <Text style={s.label}>
        {field.label}
        {(field.mandatory || field.required) && <Text style={s.required}> *</Text>}
      </Text>

      {!isOpen && (
        <View style={s.mainButtonRow}>
          <TouchableOpacity style={s.mainButton} onPress={openPanel}>
            <Text style={s.mainButtonText} numberOfLines={1}>
              {valueLabel || value || "Sélectionner"}
            </Text>
            <Text style={s.arrow}>▼</Text>
          </TouchableOpacity>
          {!!(valueLabel || value) && (
            <TouchableOpacity style={s.clearBtn} onPress={() => onSelect("", "")}>
              <Text style={s.clearBtnText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {isOpen && (
        <View style={s.panel}>
          <View style={s.refBar}>
            {multiModule && (
              <View style={s.modWrapper}>
                <TouchableOpacity
                  style={s.modBtn}
                  onPress={() => setShowModuleDropdown(!showModuleDropdown)}
                >
                  {/* Use French label if available, fallback to module key */}
                  <Text style={s.modBtnText}>{moduleLabels[selectedModule] || selectedModule}</Text>
                  <Text style={s.modBtnArrow}>{showModuleDropdown ? " ▲" : " ▼"}</Text>
                </TouchableOpacity>
                {showModuleDropdown && (
                  <View style={s.moduleDropdown}>
                    {modules.map((mod) => (
                      <TouchableOpacity
                        key={mod}
                        style={[s.moduleOption, selectedModule === mod && s.moduleOptionActive]}
                        onPress={() => switchModule(mod)}
                      >
                        <Text style={[s.moduleOptionText, selectedModule === mod && s.moduleOptionTextActive]}>
                          {moduleLabels[mod] || mod}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            )}
            <TextInput
              style={s.searchInput}
              placeholder="Saisir pour chercher"
              placeholderTextColor="#9CA3AF"
              value={search}
              onChangeText={(t) => {
                setSearch(t);
                if (debounceRef.current) clearTimeout(debounceRef.current);
                debounceRef.current = setTimeout(() => doSearchApi(t), 350);
              }}
              autoFocus
            />
            <View style={s.actions}>
              {search.length > 0 && (
                <TouchableOpacity style={s.iconBtn} onPress={() => doSearch("")}>
                  <Text style={s.iconBtnText}>✕</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={s.iconBtn} onPress={() => doSearch(search)}>
                <Text style={s.iconBtnText}>🔍</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.iconBtn, s.addBtn]}
                onPress={() => { closeAll(); onQuickCreate(selectedModule); }}
              >
                <Text style={s.addBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView style={s.results} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {loadingRef && <Text style={s.hint}>Chargement...</Text>}
            {!loadingRef && results.length === 0 && <Text style={s.hint}>Aucun résultat</Text>}
            {results.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={s.resultItem}
                onPress={() => { onSelect(item.id, item.label); closeAll(); }}
              >
                <Text style={s.resultText}>{item.label}</Text>
              </TouchableOpacity>
            ))}
            {!loadingRef && hasMore && results.length > 0 && (
              <TouchableOpacity style={s.loadMoreBtn} onPress={loadMore} disabled={loadingMore}>
                {loadingMore
                  ? <ActivityIndicator size="small" color="#0F766E" />
                  : <Text style={s.loadMoreText}>Charger plus...</Text>
                }
              </TouchableOpacity>
            )}
          </ScrollView>

          <TouchableOpacity style={s.closePanel} onPress={closeAll}>
            <Text style={s.closePanelText}>Fermer</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────
// QUICK CREATE MODAL
// ─────────────────────────────────────────────
type QuickCreateModalProps = {
  visible: boolean;
  module: string;
  onClose: () => void;
  onCreated: (id: string, label: string) => void;
  navigation: any;
};

function QuickCreateModal({ visible, module, onClose, onCreated, navigation }: QuickCreateModalProps) {
  const [fields, setFields] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openSelect, setOpenSelect] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showDate, setShowDate] = useState<string | null>(null);
  // French label computed synchronously
  const moduleLabel = useModuleLabel(module);

  useEffect(() => {
    if (visible && module) {
      loadFields();
      loadUsers();
    }
  }, [visible, module]);

  const loadUsers = async () => {
    try {
      const list = await getUsersList();
      setUsers(Array.isArray(list) ? list : []);
    } catch (err) { console.log("Users error", err); }
  };

  const loadFields = async () => {
    try {
      setLoading(true);
      setForm({});
      setFields([]);
      const allFields = await getModuleFields(module);
      if (!allFields || !Array.isArray(allFields)) return;

      let finalFields = allFields;
      if (module === "Calendar" || module === "Events") {
        const orderedNames = ["subject","date_start","due_date","eventstatus","activitytype","assigned_user_id","parent_id","contact_id","projectid","description"];
        finalFields = [...allFields].sort((a: any, b: any) => {
          const indexA = orderedNames.indexOf(a.name);
          const indexB = orderedNames.indexOf(b.name);
          if (indexA === -1 && indexB === -1) return 0;
          if (indexA === -1) return 1;
          if (indexB === -1) return -1;
          return indexA - indexB;
        });
      } else {
        const quickFields = allFields.filter((f: any) => f.mandatory || f.required);
        finalFields = quickFields.length >= 2 ? quickFields : allFields.slice(0, 6);
      }

      setFields(finalFields);
      const stripH = (s: string) => {
        if (!s || !s.includes("<")) return s;
        const t = [...s.matchAll(/title="([^"]+)"/g)].map(m => m[1]);
        if (t.length > 0) return t.join(", ");
        return s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
      };
      const initial: any = {};
      finalFields.forEach((f: any) => {
        const raw = f.defaultValue || "";
        initial[f.name] = typeof raw === "string" && raw.includes("<") ? stripH(raw) : raw;
        if (uitypeIs(f, 56) || getFieldComponent(f) === "boolean") initial[f.name] = "0";
        if (f.name === "date_start" && !initial[f.name]) initial[f.name] = new Date().toISOString();
      });
      setForm(initial);
    } catch (err) {
      console.error("Fields error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: any, label?: string) => {
    setForm((prev: any) => ({
      ...prev,
      [field]: value,
      [`${field}_label`]: label || prev[`${field}_label`],
    }));
  };

  const handleSave = async () => {
    const missing: string[] = [];

    fields.forEach((f: any) => {
      if ((f.mandatory || f.required) && !form[f.name]) {
        missing.push(f.label);
      }
    });

    if (missing.length > 0) {
      alert(`Champs obligatoires:\n${missing.join("\n")}`);
      return;
    }

    try {
      setSaving(true);

      const data: any = {};
      Object.keys(form).forEach((key) => {
        if (
          form[key] !== "" &&
          form[key] !== null &&
          form[key] !== undefined
        ) {
          data[key] = form[key];
        }
      });

      const response = await createRecord(module, data);

      if (response?.status === 0) {
        alert(response?.error?.message || "Erreur");
        return;
      }

      const record = response?.result || response;

      const newId: string =
        record?.id?.toString() ||
        record?.record_id?.toString() ||
        record?.crmid?.toString() ||
        "";

      if (!newId) {
        alert("Erreur ID");
        return;
      }

      const newLabel: string =
        record?.name ||
        extractLabel(record) ||
        newId;

      onCreated(newId, newLabel);

    } catch (err) {
      console.log("Quick create error", err);
      alert("Erreur lors de la création");
    } finally {
      setSaving(false);
    }
  };

  const renderQField = (field: any) => {
    const value = form[field.name] || null;
    const type = getFieldComponent(field);

    const isReferenceField = uitypeIs(field, 10) || type === "reference" ||
      (field.refersTo && Array.isArray(field.refersTo) && field.refersTo.length > 0);
    const isUserField = type === "owner" || uitypeIs(field, 53, 52) || field.refersTo === "Users";

    if (isReferenceField && !isUserField) {
      return (
        <ReferenceField
          key={field.name}
          field={field}
          value={value}
          valueLabel={form[`${field.name}_label`] || ""}
          onSelect={(id, label) => handleChange(field.name, id, label)}
          onQuickCreate={() => {}}
          styleVariant="modal"
        />
      );
    }

    if (isUserField) {
      const isOpen = openSelect === field.name;
      const filtered = users.filter((u) => (u.recordLabel || "").toLowerCase().includes(search.toLowerCase()));
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TouchableOpacity style={qStyles.dropdown} onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}>
            <View style={qStyles.dropdownHeader}>
              <Text style={qStyles.dropdownText}>{users.find((u) => u.id === value)?.recordLabel || "Sélectionner un utilisateur"}</Text>
              <Text style={qStyles.arrow}>{isOpen ? "▲" : "▼"}</Text>
            </View>
          </TouchableOpacity>
          {isOpen && (
            <View style={qStyles.selectBox}>
              <TextInput style={qStyles.searchInput} placeholder="Rechercher..." value={search} onChangeText={setSearch} />
              <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled>
                {filtered.map((user: any) => (
                  <TouchableOpacity key={user.id} style={qStyles.option} onPress={() => { handleChange(field.name, user.id, user.recordLabel); setOpenSelect(null); }}>
                    <Text>{user.recordLabel}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    if (type === "picklist" && field.picklistvalues) {
      const options = Array.isArray(field.picklistvalues) ? field.picklistvalues : Object.values(field.picklistvalues);
      const isOpen = openSelect === field.name;
      const filteredOptions = search
        ? options.filter((opt: any) => {
            const label = typeof opt === "string" ? opt : opt?.label || opt?.value || "";
            return label.toLowerCase().includes(search.toLowerCase());
          })
        : options;
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TouchableOpacity style={[qStyles.dropdown, { flex: 1 }]} onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}>
              <View style={qStyles.dropdownHeader}>
                <Text style={qStyles.dropdownText}>{value || "Sélectionner une option"}</Text>
                <Text style={qStyles.arrow}>{isOpen ? "▲" : "▼"}</Text>
              </View>
            </TouchableOpacity>
            {!!value && !isOpen && (
              <TouchableOpacity style={{ width: 32, height: 32, borderRadius: 6, backgroundColor: "#FEE2E2", justifyContent: "center", alignItems: "center" }} onPress={() => { handleChange(field.name, ""); setOpenSelect(null); }}>
                <Text style={{ fontSize: 13, color: "#DC2626", fontWeight: "600" }}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {isOpen && (
            <View style={qStyles.selectBox}>
              <TextInput style={qStyles.searchInput} placeholder="Rechercher..." value={search} onChangeText={setSearch} />
              <ScrollView style={{ maxHeight: 150 }} nestedScrollEnabled>
                {filteredOptions.map((opt: any, i: number) => {
                  const label = typeof opt === "string" ? opt : opt?.label || opt?.value || "";
                  const val = typeof opt === "string" ? opt : opt?.value || opt?.label || "";
                  return (
                    <TouchableOpacity key={i} style={qStyles.option} onPress={() => { handleChange(field.name, val); setOpenSelect(null); }}>
                      <Text>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    if (uitypeIs(field, 26) || type === "time") {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput
            style={qStyles.input}
            value={value || ""}
            placeholder="HH:MM"
            keyboardType="numbers-and-punctuation"
            onChangeText={(text) => {
              let formatted = text.replace(/[^0-9:]/g, "");
              if (formatted.length === 2 && !formatted.includes(":")) {
                formatted = formatted + ":";
              }
              handleChange(field.name, formatted);
            }}
            maxLength={5}
          />
        </View>
      );
    }

    if (type === "date" || type === "datetime" || uitypeIs(field, 5, 6, 23, 55)) {
  const isDateTime = false;

  return (
    <View key={field.name} style={qStyles.fieldContainer}>
      <Text style={qStyles.label}>
  {field.label}
  {(field.mandatory || field.required) && (
    <Text style={qStyles.required}> *</Text>
  )}
</Text>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>

        {/* INPUT */}
        <TouchableOpacity
          style={[styles.input, { flex: 1 }]}
          onPress={() => setShowDate(field.name)}
        >
          <Text>
            {value
              ? (isDateTime
                  ? new Date(value).toLocaleString()
                  : new Date(value).toLocaleDateString())
              : (isDateTime
                  ? "Choisir date & heure"
                  : "Choisir une date")}
          </Text>
        </TouchableOpacity>

        {/* ❌ BOUTON EFFACER */}
        {value ? (
          <TouchableOpacity
            onPress={() => handleChange(field.name, "")}
            style={{
              backgroundColor: "#EF4444",
              paddingHorizontal: 10,
              paddingVertical: 8,
              borderRadius: 8,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "600" }}>✕</Text>
          </TouchableOpacity>
        ) : null}

      </View>

      {/* DATE PICKER */}
      {showDate === field.name && (
        <DateTimePicker
          value={value ? new Date(value) : new Date()}
          mode="date"
          display={Platform.OS === "ios" ? "default" : "calendar"}
          onChange={(event, selectedDate) => {

            if (event.type === "dismissed") {
              setShowDate(null);
              return;
            }

            setShowDate(null);

            if (!selectedDate) return;

            const date = selectedDate.toISOString().split("T")[0];
            handleChange(field.name, date);
          }}
        />
      )}
    </View>
  );
}
    if (type === "textarea" || uitypeIs(field, 19, 20, 101)) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={[qStyles.input, { height: 80, textAlignVertical: "top" }]} value={value} placeholder={field.label} multiline numberOfLines={3} onChangeText={(text) => handleChange(field.name, text)} />
        </View>
      );
    }

    if (type === "boolean" || field.type === "boolean" || uitypeIs(field, 56)) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TouchableOpacity style={[qStyles.checkbox, value === "1" && { backgroundColor: "#0F766E" }]} onPress={() => handleChange(field.name, value === "1" ? "0" : "1")}>
            {value === "1" && <Text style={{ color: "#fff" }}>✓</Text>}
          </TouchableOpacity>
        </View>
      );
    }

    if (
  type === "currency"
) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={qStyles.input} value={String(value)} placeholder={field.label} keyboardType="numeric" onChangeText={(text) => handleChange(field.name, text.replace(/[^0-9.-]/g, ""))} />
        </View>
      );
    }

    if (type === "email" || uitypeIs(field, 85)) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={qStyles.input} value={value} placeholder={field.label} keyboardType="email-address" autoCapitalize="none" onChangeText={(text) => handleChange(field.name, text)} />
        </View>
      );
    }

    if (type === "phone" || uitypeIs(field, 86)) {
      return (
        <View key={field.name} style={qStyles.fieldContainer}>
          <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
          <TextInput style={qStyles.input} value={value} placeholder={field.label} keyboardType="phone-pad" onChangeText={(text) => handleChange(field.name, text)} />
        </View>
      );
    }

    return (
      <View key={field.name} style={qStyles.fieldContainer}>
        <Text style={qStyles.label}>{field.label}{(field.mandatory || field.required) && <Text style={qStyles.required}> *</Text>}</Text>
        <TextInput style={qStyles.input} value={value} placeholder={field.label} onChangeText={(text) => handleChange(field.name, text)} />
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={qStyles.backdrop} activeOpacity={1} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={qStyles.modalWrapper} pointerEvents="box-none">
        <View style={qStyles.modalBox}>
          <View style={qStyles.modalHeader}>
            {/* ✅ French label from API — fallback to module key while loading */}
            <Text style={qStyles.modalTitle}>+ Création : {moduleLabel || module}</Text>
            <View style={qStyles.headerActions}>
              <TouchableOpacity style={qStyles.saveIconBtn} onPress={handleSave} disabled={saving}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={qStyles.saveIconText}>✓</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={qStyles.closeBtn} onPress={onClose}>
                <Text style={qStyles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView style={qStyles.modalBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} nestedScrollEnabled>
            {loading ? (
              <View style={qStyles.loaderBox}>
                <ActivityIndicator size="large" color="#0F766E" />
                <Text style={{ marginTop: 8, color: "#6B7280" }}>Chargement des champs...</Text>
              </View>
            ) : (
              <>
                {fields.map((field) => renderQField(field))}
                <View style={qStyles.fullFormRow}>
                  <Text style={qStyles.fullFormText}>Pour plus de champs →</Text>
                  <TouchableOpacity onPress={() => { onClose(); navigation.push("DynamicAddScreen", { module }); }}>
                    <Text style={qStyles.fullFormLink}>Aller au formulaire complet</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─────────────────────────────────────────────
// MAIN SCREEN
// ─────────────────────────────────────────────
export default function DynamicAddScreen({ navigation, route }: Props) {
  const { module } = route.params;

  const [fields, setFields] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  // ✅ French label — computed synchronously, no API call needed
  const moduleLabel = useModuleLabel(module);

  const [image, setImage] = useState<any>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const [openSelect, setOpenSelect] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showDate, setShowDate] = useState<string | null>(null);

  const [quickCreateModule, setQuickCreateModule] = useState<string>("");
  const [quickCreateField, setQuickCreateField] = useState<string>("");
  const [showQuickCreate, setShowQuickCreate] = useState(false);

  useEffect(() => {
    loadFields();
    loadUsers();
    // ✅ Update navigation header title with French label
    navigation.setOptions({ title: moduleLabel });
  }, [module]);

  const loadUsers = async () => {
    try {
      const list = await getUsersList();
      setUsers(Array.isArray(list) ? list : []);
    } catch (err) { console.log("Users error", err); }
  };

  const stripHtml = (html: string): string => {
    if (!html || !html.includes("<")) return html;
    const titles = [...html.matchAll(/title="([^"]+)"/g)].map(m => m[1]);
    if (titles.length > 0) return titles.join(", ");
    return html
      .replace(/<[^>]*>/g, "")
      .replace(/&apos;/g, "'").replace(/&#039;/g, "'")
      .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(d))
      .trim();
  };

  const loadFields = async () => {
    try {
      setLoading(true);
      const allFields = await getModuleFields(module);
      if (!allFields || !Array.isArray(allFields)) { setFields([]); return; }
      setFields(allFields);
      const initial: any = {};
      allFields.forEach((f: any) => {
        const raw = f.defaultValue || "";
        initial[f.name] = typeof raw === "string" && raw.includes("<") ? stripHtml(raw) : raw;
        if (uitypeIs(f, 56) || getFieldComponent(f) === "boolean") initial[f.name] = "0";
      });
     
  if (module === "Calendar" || module === "Events") {
    const today = new Date().toISOString().split("T")[0];
    if (!initial.date_start) initial.date_start = today;
    if (!initial.due_date) initial.due_date = today;
    if (!initial.time_start) initial.time_start = "09:00";
    if (!initial.time_end) initial.time_end = "10:00";
  }

      setForm(initial);
    } catch (err: any) {
      console.error("Fields error:", err);
      alert(`Erreur chargement des champs: ${err.message || "Erreur inconnue"}`);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: any, label?: string) => {
    setForm((prev: any) => ({
      ...prev,
      [field]: value,
      [`${field}_label`]: label || prev[`${field}_label`],
    }));
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.7,
    });
    if (!result.canceled) {
      const asset = result.assets[0];
      setImage(asset);
      setImagePreview(asset.uri);
    }
  };

  const uploadImage = async (recordId: string) => {
    if (!image) return;
    try {
      await uploadImageService(module, recordId, {
        uri:  image.uri,
        name: image.fileName || "photo.jpg",
        type: image.mimeType || "image/jpeg",
      });
    } catch (err) {
      console.log("UPLOAD ERROR:", err);
    }
  };

  const handleSave = async () => {
    try {
      const missingFields: string[] = [];
      fields.forEach((field: any) => {
        if ((field.mandatory || field.required) && !form[field.name]) missingFields.push(field.label);
      });
      if (missingFields.length > 0) { alert(`Champs obligatoires manquants:\n${missingFields.join("\n")}`); return; }

      const INTERNAL_FIELDS = new Set([
        "isconvertedfromlead", "converted", "convertedfromlead",
        "id", "crmid", "smcreatorid", "smownerid", "modifiedby",
        "createdtime", "modifiedtime",
      ]);

      const data: any = {};
      Object.keys(form).forEach((key) => {
        if (key === "imagename") return;
        if (key.endsWith("_label")) return;
        if (INTERNAL_FIELDS.has(key)) return;
        if (form[key] !== "" && form[key] !== null && form[key] !== undefined) data[key] = form[key];
      });

      const result = await createRecord(module, data);
      console.log("CREATE RESULT:", result);

      const newId =
        result?.result?.id?.toString() ||
        result?.id?.toString() ||
        result?.record_id?.toString() ||
        result?.crmid?.toString();

      console.log("NEW ID:", newId);

      if (!newId) {
        alert("Erreur: ID non récupéré");
        return;
      }

      if (image) {
        await uploadImage(newId);
      }

      if (imagePreview) {
        await AsyncStorage.setItem(`img_local_${newId}`, imagePreview);
      }

      alert("Enregistrement créé avec succès");
      navigation.goBack();
    } catch (err) {
      console.log("Create error", err);
      alert("Erreur lors de la création");
    }
  };

  const renderLabel = (field: any) => (
    <Text style={styles.label}>
      {field.label}
      {(field.mandatory || field.required) && <Text style={styles.required}> *</Text>}
    </Text>
  );

  const renderField = (field: any) => {
    const value = form[field.name] || null;
    const type = getFieldComponent(field);


    const isReferenceField = uitypeIs(field, 10) || type === "reference" ||
      (field.refersTo && Array.isArray(field.refersTo) && field.refersTo.length > 0);
    const isUserField = type === "owner" || uitypeIs(field, 53, 52) || field.refersTo === "Users";

    const rawTypeName = typeof field.type === "object" ? field.type?.name : field.type;
    if (field.name === "imagename" || uitypeIs(field, 69) || type === "image" ||
        String(rawTypeName).toLowerCase() === "image" || String(rawTypeName).toLowerCase() === "blob") {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity style={styles.imagePicker} onPress={pickImage}>
            {imagePreview ? (
              <Image
                source={{ uri: imagePreview }}
                style={styles.imagePreview}
                resizeMode="cover"
              />
            ) : (
              <Text style={styles.imagePickerText}>📷 Choisir une image</Text>
            )}
          </TouchableOpacity>
        </View>
      );
    }

    if (isUserField) {
      const isOpen = openSelect === field.name;
      const filteredUsers = users.filter((u) => (u.recordLabel || "").toLowerCase().includes(search.toLowerCase()));
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity style={styles.dropdown} onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}>
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownText}>{users.find((u) => u.id === value)?.recordLabel || "Sélectionner un utilisateur"}</Text>
              <Text style={styles.arrow}>{isOpen ? "▲" : "▼"}</Text>
            </View>
          </TouchableOpacity>
          {isOpen && (
            <View style={styles.selectBox}>
              <TextInput style={styles.searchInput} placeholder="Rechercher..." value={search} onChangeText={setSearch} />
              <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                {filteredUsers.map((user: any) => (
                  <TouchableOpacity key={user.id} style={styles.option} onPress={() => { handleChange(field.name, user.id, user.recordLabel); setOpenSelect(null); }}>
                    <Text>{user.recordLabel}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }

    if (isReferenceField) {
      return (
        <View key={field.name} style={styles.referenceWrapper}>
          <ReferenceField
            field={field}
            value={value}
            valueLabel={form[`${field.name}_label`] || ""}
            onSelect={(id, label) => handleChange(field.name, id, label)}
            onQuickCreate={(mod) => { setQuickCreateModule(mod); setQuickCreateField(field.name); setShowQuickCreate(true); }}
            styleVariant="main"
          />
        </View>
      );
    }

    if (uitypeIs(field, 33, 34) || type === "multipicklist") {
      const options = Array.isArray(field.picklistvalues) ? field.picklistvalues : Object.values(field.picklistvalues);
      const selectedValues = value ? (Array.isArray(value) ? value : value.split(",")) : [];
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <View style={styles.multiselectContainer}>
            {options.map((opt: any, i: number) => {
              const val = typeof opt === "string" ? opt : opt.value;
              const isSelected = selectedValues.includes(val);
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.multiselectOption, isSelected && styles.multiselectSelected]}
                  onPress={() => {
                    let newSelected = [...selectedValues];
                    if (isSelected) { newSelected = newSelected.filter((v) => v !== val); } else { newSelected.push(val); }
                    handleChange(field.name, newSelected.join(","));
                  }}
                >
                  <Text style={isSelected ? styles.multiselectTextSelected : styles.multiselectText}>
                    {typeof opt === "string" ? opt : opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      );
    }

    if (type === "picklist" && field.picklistvalues) {
      const options = Array.isArray(field.picklistvalues) ? field.picklistvalues : Object.values(field.picklistvalues);
      const isOpen = openSelect === field.name;
      const filteredOptions = search
        ? options.filter((opt: any) => {
            const label = typeof opt === "string" ? opt : opt?.label || opt?.value || "";
            return label.toLowerCase().includes(search.toLowerCase());
          })
        : options;
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TouchableOpacity style={[styles.dropdown, { flex: 1 }]} onPress={() => { setOpenSelect(isOpen ? null : field.name); setSearch(""); }}>
              <View style={styles.dropdownHeader}>
                <Text style={styles.dropdownText}>{value || "Sélectionner une option"}</Text>
                <Text style={styles.arrow}>{isOpen ? "▲" : "▼"}</Text>
              </View>
            </TouchableOpacity>
            {!!value && !isOpen && (
              <TouchableOpacity style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: "#FEE2E2", justifyContent: "center", alignItems: "center" }} onPress={() => { handleChange(field.name, ""); setOpenSelect(null); }}>
                <Text style={{ fontSize: 14, color: "#DC2626", fontWeight: "600" }}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
          {isOpen && (
            <View style={styles.selectBox}>
              <TextInput style={styles.searchInput} placeholder="Rechercher..." value={search} onChangeText={setSearch} />
              <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                {filteredOptions.map((opt: any, i: number) => {
                  const label = typeof opt === "string" ? opt : opt?.label || opt?.value || "";
                  const val = typeof opt === "string" ? opt : opt?.value || opt?.label || "";
                  return (
                    <TouchableOpacity key={`${field.name}_${i}`} style={styles.option} onPress={() => { handleChange(field.name, val); setOpenSelect(null); }}>
                      <Text>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>
      );
    }
    if (uitypeIs(field, 26) || type === "time") {
  return (
    <View key={field.name} style={styles.fieldContainer}>
      {renderLabel(field)}
      <TextInput
        style={styles.input}
        value={value || ""}
        placeholder="HH:MM"
        keyboardType="numbers-and-punctuation"
        onChangeText={(text) => {
          let formatted = text.replace(/[^0-9:]/g, "");
          if (formatted.length === 2 && !formatted.includes(":")) {
            formatted = formatted + ":";
          }
          handleChange(field.name, formatted);
        }}
        maxLength={5}
      />
    </View>
  );
}


    if (type === "date" || type === "datetime" || uitypeIs(field, 5, 6, 23, 55)) {
  const isDateTime = false;

  return (
    <View key={field.name} style={styles.fieldContainer}>
      {renderLabel(field)}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>

        {/* INPUT */}
        <TouchableOpacity
          style={[styles.input, { flex: 1 }]}
          onPress={() => setShowDate(field.name)}
        >
          <Text>
            {value
              ? (isDateTime
                  ? new Date(value).toLocaleString()
                  : new Date(value).toLocaleDateString())
              : (isDateTime
                  ? "Choisir date & heure"
                  : "Choisir une date")}
          </Text>
        </TouchableOpacity>

        {/* ❌ BOUTON EFFACER */}
        {value ? (
          <TouchableOpacity
            onPress={() => handleChange(field.name, "")}
            style={{
              backgroundColor: "#EF4444",
              paddingHorizontal: 10,
              paddingVertical: 8,
              borderRadius: 8,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "600" }}>✕</Text>
          </TouchableOpacity>
        ) : null}

      </View>

      {/* DATE PICKER */}
      {showDate === field.name && (
        <DateTimePicker
          value={value ? new Date(value) : new Date()}
          mode="date"
          display={Platform.OS === "ios" ? "default" : "calendar"}
          onChange={(event, selectedDate) => {

            if (event.type === "dismissed") {
              setShowDate(null);
              return;
            }

            setShowDate(null);

            if (!selectedDate) return;

            const date = selectedDate.toISOString().split("T")[0];
            handleChange(field.name, date);
          }}
        />
      )}
    </View>
  );
}

    if (type === "boolean" || field.type === "boolean" || uitypeIs(field, 56)) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity style={[styles.checkbox, value === "1" && { backgroundColor: "#0F766E" }]} onPress={() => handleChange(field.name, value === "1" ? "0" : "1")}>
            {value === "1" && <Text style={{ color: "#fff" }}>✓</Text>}
          </TouchableOpacity>
        </View>
      );
    }

    if (
  type === "currency"
) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput style={styles.input} value={String(value)} placeholder={field.label} keyboardType="numeric" onChangeText={(text) => handleChange(field.name, text.replace(/[^0-9.-]/g, ""))} />
        </View>
      );
    }

    if (type === "email" || uitypeIs(field, 85)) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput style={styles.input} value={value} placeholder={field.label} keyboardType="email-address" autoCapitalize="none" onChangeText={(text) => handleChange(field.name, text)} />
        </View>
      );
    }

    if (type === "phone" || uitypeIs(field, 86)) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput style={styles.input} value={value} placeholder={field.label} keyboardType="phone-pad" onChangeText={(text) => handleChange(field.name, text)} />
        </View>
      );
    }

    if (type === "textarea" || uitypeIs(field, 19, 20, 101)) {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TextInput style={[styles.input, { height: 100, textAlignVertical: "top" }]} value={value} placeholder={field.label} multiline numberOfLines={4} onChangeText={(text) => handleChange(field.name, text)} />
        </View>
      );
    }

    return (
      <View key={field.name} style={styles.fieldContainer}>
        {renderLabel(field)}
        <TextInput style={styles.input} value={value} placeholder={field.label} onChangeText={(text) => handleChange(field.name, text)} />
      </View>
    );
  };

  if (loading) {
    return <View style={styles.loader}><ActivityIndicator size="large" /></View>;
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 100 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* ✅ Dynamic French label — shows module key while loading, then replaces with French label */}
          <Text style={styles.title}>
            Ajouter {moduleLabel || module}
          </Text>

          {fields.map((field) => renderField(field))}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={() => navigation.goBack()}
          >
            <Text>Annuler</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.saveButton}
            onPress={handleSave}
          >
            <Text style={{ color: "#fff" }}>Enregistrer</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <QuickCreateModal
        visible={showQuickCreate}
        module={quickCreateModule}
        navigation={navigation}
        onClose={() => setShowQuickCreate(false)}
        onCreated={(newId, newLabel) => {
          if (quickCreateField) {
            handleChange(quickCreateField, newId, newLabel);
          }
          setShowQuickCreate(false);
        }}
      />
    </SafeAreaView>
  );
}

// ─────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9FAFB" },
  title: { fontSize: 22, fontWeight: "700", marginTop: 40, marginBottom: 20 },
  fieldContainer: { marginBottom: 18 },
  referenceWrapper: { marginBottom: 18, zIndex: 100, elevation: 100 },
  label: { fontSize: 14, marginBottom: 6, fontWeight: "600" },
  required: { color: "red", fontWeight: "bold" },
  input: {
    backgroundColor: "#fff",
    borderRadius: 10,
    height: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    justifyContent: "center",
  },
  imagePicker: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    height: 120,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  imagePreview: {
    width: "100%",
    height: "100%",
  },
  imagePickerText: { color: "#6B7280", fontSize: 14 },
  dropdown: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 14,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 15,
    borderTopWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#FFF",
  },
  dropdownHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dropdownText: { fontSize: 14 },
  arrow: { fontSize: 16, color: "#6B7280" },
  selectBox: { backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", marginTop: 4 },
  searchInput: { borderBottomWidth: 1, borderColor: "#E5E7EB", padding: 10 },
  option: { padding: 14, borderBottomWidth: 1, borderColor: "#eee" },
  checkbox: { width: 28, height: 28, borderWidth: 1, borderColor: "#ccc", borderRadius: 4, justifyContent: "center", alignItems: "center" },
  multiselectContainer: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  multiselectOption: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: "#F3F4F6", borderWidth: 1, borderColor: "#E5E7EB" },
  multiselectSelected: { backgroundColor: "#0F766E", borderColor: "#0F766E" },
  multiselectText: { color: "#374151" },
  multiselectTextSelected: { color: "#FFFFFF", fontWeight: "600" },
  cancelButton: { flex: 1, backgroundColor: "#E5E7EB", padding: 15, borderRadius: 12, alignItems: "center", marginRight: 10 },
  saveButton: { flex: 1, backgroundColor: "#0F766E", padding: 15, borderRadius: 12, alignItems: "center" },
  loader: { flex: 1, justifyContent: "center", alignItems: "center" },
});

// ─────────────────────────────────────────────
// STYLES - QUICK CREATE MODAL
// ─────────────────────────────────────────────
const qStyles = StyleSheet.create({
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" },
  modalWrapper: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 16 },
  modalBox: { width: "100%", maxHeight: "85%", backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 20, elevation: 10 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderColor: "#F3F4F6", backgroundColor: "#fff" },
  modalTitle: { fontSize: 16, fontWeight: "700", color: "#111827", flex: 1 },
  headerActions: { flexDirection: "row", gap: 8, alignItems: "center" },
  saveIconBtn: { backgroundColor: "#0F766E", width: 36, height: 36, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  saveIconText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  closeBtn: { backgroundColor: "#F3F4F6", width: 36, height: 36, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  closeBtnText: { fontSize: 16, color: "#6B7280", fontWeight: "600" },
  modalBody: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  loaderBox: { paddingVertical: 40, alignItems: "center" },
  fieldContainer: { marginBottom: 16 },
  label: { fontSize: 13, marginBottom: 5, fontWeight: "600", color: "#374151" },
  required: { color: "red" },
  input: { backgroundColor: "#F9FAFB", borderRadius: 8, height: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: "#E5E7EB", justifyContent: "center" },
  dropdown: { backgroundColor: "#F9FAFB", borderRadius: 8, borderWidth: 1, borderColor: "#E5E7EB", padding: 12 },
  dropdownHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dropdownText: { fontSize: 14, color: "#374151" },
  arrow: { fontSize: 14, color: "#6B7280" },
  selectBox: { backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#E5E7EB", marginTop: 4 },
  searchInput: { borderBottomWidth: 1, borderColor: "#E5E7EB", padding: 10, fontSize: 14 },
  option: { padding: 12, borderBottomWidth: 1, borderColor: "#F3F4F6" },
  checkbox: { width: 28, height: 28, borderWidth: 1, borderColor: "#ccc", borderRadius: 4, justifyContent: "center", alignItems: "center" },
  fullFormRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", paddingVertical: 16, gap: 6 },
  fullFormText: { color: "#9CA3AF", fontSize: 13 },
  fullFormLink: { color: "#4F46E5", fontSize: 13, fontWeight: "600" },
});

// ─────────────────────────────────────────────
// SHARED REFERENCE FIELD STYLES
// ─────────────────────────────────────────────
const makeRefStyles = (modal: boolean) =>
  StyleSheet.create({
    container: { marginBottom: 0 },
    label: { fontSize: modal ? 13 : 14, fontWeight: "600", marginBottom: modal ? 5 : 6, color: modal ? "#374151" : "#111827" },
    required: { color: "red" },
    mainButtonRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    mainButton: { flex: 1, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: modal ? "#F9FAFB" : "#fff", borderRadius: modal ? 8 : 10, borderWidth: 1, borderColor: "#E5E7EB", paddingHorizontal: modal ? 12 : 14, paddingVertical: modal ? 11 : 13 },
    mainButtonText: { fontSize: 14, color: "#374151", flex: 1 },
    arrow: { fontSize: modal ? 12 : 14, color: "#6B7280", marginLeft: modal ? 6 : 8 },
    clearBtn: { width: modal ? 32 : 36, height: modal ? 32 : 36, borderRadius: modal ? 6 : 8, backgroundColor: "#FEE2E2", justifyContent: "center", alignItems: "center" },
    clearBtnText: { fontSize: modal ? 13 : 14, color: "#DC2626", fontWeight: "600" },
    panel: { backgroundColor: "#fff", borderRadius: modal ? 8 : 10, borderWidth: 1, borderColor: "#E5E7EB", overflow: "visible" },
    refBar: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: "#E5E7EB", overflow: "visible", zIndex: 10 },
    modWrapper: { position: "relative", zIndex: 9999, elevation: 9999, overflow: "visible" },
    modBtn: { flexDirection: "row", alignItems: "center", paddingHorizontal: modal ? 10 : 12, paddingVertical: modal ? 11 : 13, borderRightWidth: 1, borderColor: "#E5E7EB" },
    modBtnText: { fontSize: modal ? 12 : 13, fontWeight: "600", color: "#111827" },
    modBtnArrow: { fontSize: modal ? 10 : 11, color: "#6B7280", marginLeft: 4 },
    moduleDropdown: { position: "absolute", top: modal ? 44 : 48, left: 0, zIndex: 9999, elevation: 9999, backgroundColor: "#fff", borderRadius: 8, borderWidth: 1, borderColor: "#E5E7EB", minWidth: modal ? 140 : 150, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
    moduleOption: { paddingVertical: modal ? 10 : 11, paddingHorizontal: modal ? 12 : 14, borderBottomWidth: 1, borderColor: "#F3F4F6" },
    moduleOptionActive: { backgroundColor: "#0F766E" },
    moduleOptionText: { fontSize: modal ? 13 : 14, color: "#374151" },
    moduleOptionTextActive: { color: "#fff", fontWeight: "600" },
    searchInput: { flex: 1, fontSize: modal ? 13 : 14, color: "#111827", paddingVertical: modal ? 9 : 11, paddingHorizontal: modal ? 8 : 10 },
    actions: { flexDirection: "row", alignItems: "center", paddingRight: 6, gap: 4 },
    iconBtn: { width: modal ? 30 : 34, height: modal ? 30 : 34, borderRadius: modal ? 6 : 8, backgroundColor: "#F3F4F6", justifyContent: "center", alignItems: "center" },
    iconBtnText: { fontSize: modal ? 13 : 14 },
    addBtn: { backgroundColor: "#0F766E" },
    addBtnText: { fontSize: modal ? 18 : 20, color: "#fff", fontWeight: "700", lineHeight: modal ? 20 : 22 },
    results: { maxHeight: modal ? 250 : 320 },
    resultItem: { paddingVertical: modal ? 10 : 12, paddingHorizontal: modal ? 12 : 14, borderBottomWidth: 1, borderColor: "#F3F4F6" },
    resultText: { fontSize: modal ? 13 : 14, color: "#111827" },
    hint: { padding: modal ? 12 : 14, color: "#9CA3AF", fontSize: modal ? 12 : 13, textAlign: "center" },
    loadMoreBtn: { alignItems: "center", paddingVertical: modal ? 10 : 12, borderTopWidth: 1, borderColor: "#E5E7EB", backgroundColor: "#F9FAFB" },
    loadMoreText: { fontSize: modal ? 12 : 13, color: "#0F766E", fontWeight: "600" },
    closePanel: { alignItems: "center", paddingVertical: 12, borderTopWidth: 1, borderColor: "#F3F4F6" },
    closePanelText: { fontSize: 14, color: "#6B7280" },
  });

const refStyles = makeRefStyles(false);
const refModalStyles = makeRefStyles(true);