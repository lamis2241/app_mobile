// src/screens/DynamicEditScreen.tsx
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
} from "react-native";
import { Image } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import DateTimePicker from "@react-native-community/datetimepicker";

import { getModuleFields, updateRecord, searchReference, createRecord, getModuleLabelFr } from "../services/moduleApi";
import { getUsersList } from "../services/userApi";
import { getFieldComponent, uitypeIs } from "../utils/fieldsMapper";
import { uploadImage as uploadImageAPI } from "../services/imageApi";
import { fetchImageWithAuth } from "../services/imageApi";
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

  // ✅ French labels — synchronous from mapping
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
      setHasMore(res.hasMore !== undefined ? res.hasMore === true : newResults.length === LIMIT);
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
                  {/* ✅ French label */}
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
                          {/* ✅ French label */}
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
                  : <Text style={s.loadMoreText}>Charger plus...</Text>}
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
  // ✅ French label — synchronous
  const moduleLabel = useModuleLabel(module);

  useEffect(() => {
    if (visible && module) { loadFields(); loadUsers(); }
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
      const quickFields = allFields.filter((f: any) => f.mandatory || f.required);
      const finalFields = quickFields.length >= 2 ? quickFields : allFields.slice(0, 6);
      setFields(finalFields);
      const initial: any = {};
      finalFields.forEach((f: any) => {
        initial[f.name] = f.defaultValue || "";
        if (uitypeIs(f, 56) || getFieldComponent(f) === "boolean") initial[f.name] = "0";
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
    try {
      const missingFields: string[] = [];
      fields.forEach((field: any) => {
        const value = form[field.name];
        if ((field.mandatory || field.required)) {
          if (!value || value === "" || value === "0") {
            missingFields.push(field.label);
          }
        }
      });

      if (missingFields.length > 0) {
        alert(`Champs obligatoires manquants:\n${missingFields.join("\n")}`);
        return;
      }

      setSaving(true);
      const data: any = {};

      Object.keys(form).forEach((key) => {
        if (key.endsWith("_label")) return;
        let value = form[key];
        if (value === undefined) return;

if (value === null || value === "") {
  data[key] = ""; // 👈 هذا المهم
  return;
}

        const fieldMeta = fields.find((f: any) => f.name === key);
        if (!fieldMeta) return;

        const isReference =
          fieldMeta.uitype === 10 ||
          fieldMeta.type === "reference" ||
          (fieldMeta.refersTo && fieldMeta.refersTo.length);

        if (isReference) {
          if (!value) return;
          const isValidId =
            /^\d+(x\d+)?$/.test(String(value)) ||
            /^\w+:\d+(x\d+)?$/.test(String(value));
          if (!isValidId) return;
          data[key] = value;
          return;
        }

        if (fieldMeta.uitype === 7) {
          const num = parseInt(value, 10);
          if (!isNaN(num)) data[key] = num;
          return;
        }

        if (fieldMeta.uitype === 71) {
          const num = parseFloat(value);
          if (!isNaN(num)) data[key] = num;
          return;
        }

        if (fieldMeta.uitype === 56 || fieldMeta.type === "boolean") {
          data[key] = value === "1" || value === true;
          return;
        }

        data[key] = value;
      });

      const result = await createRecord(module, data);

      if (!result || result.status !== 1) {
        alert(result?.error?.message || "Erreur lors de la création");
        setSaving(false);
        return;
      }

      const apiResult = result.result || result;
      const newId =
        apiResult?.id?.toString() ||
        apiResult?.record_id?.toString() ||
        apiResult?.crmid?.toString() ||
        "";

      const moduleNameFieldMap: any = {
        Accounts: "accountname",
        Contacts: "lastname",
        HelpDesk: "ticket_title",
        Leads: "lastname",
        Potentials: "potentialname",
      };

      const nameFieldName =
        moduleNameFieldMap[module] ||
        fields.find((f: any) => ["name", "subject", "title"].includes(f.name))?.name;

      const newLabel =
        apiResult?.name ||
        apiResult?.label ||
        apiResult?.recordLabel ||
        form[nameFieldName] ||
        newId;

      onCreated(String(newId), String(newLabel));
      onClose();
    } catch (err: any) {
      alert("Erreur: " + JSON.stringify(err?.response?.data || err.message));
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
      const filtered = users.filter((u) => u.recordLabel.toLowerCase().includes(search.toLowerCase()));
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

    if (type === "date" || type === "datetime" || uitypeIs(field, 5, 6, 23, 55)) {
  const isDateTime = false;

  return (
    <View key={field.name} style={styles.fieldContainer}>
<Text style={qStyles.label}>
  {field.label}
  {(field.mandatory || field.required) && (
    <Text style={qStyles.required}> *</Text>
  )}
</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>

        <TouchableOpacity
          style={[styles.input, { flex: 1 }]}
          onPress={() => setShowDate(field.name)}
        >
          <Text>
            {value && !isNaN(new Date(value).getTime())
              ? (isDateTime
                  ? new Date(value).toLocaleString()
                  : new Date(value).toLocaleDateString())
              : (isDateTime
                  ? "Choisir date & heure"
                  : "Choisir une date")}
          </Text>
        </TouchableOpacity>

        {value ? (
          <TouchableOpacity
            onPress={() => {
              handleChange(field.name, "");
              setShowDate(null);
            }}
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

      {showDate === field.name && (
        <DateTimePicker
          value={value && !isNaN(new Date(value).getTime()) ? new Date(value) : new Date()}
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
            {/* ✅ French label */}
            <Text style={qStyles.modalTitle}>+ Création : {moduleLabel}</Text>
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
// MAIN SCREEN — EDIT
// ─────────────────────────────────────────────
export default function DynamicEditScreen({ navigation, route }: Props) {
  const { module, record } = route.params;

  const [fields, setFields] = useState<any[]>([]);
  const [form, setForm] = useState<any>({});
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // ✅ French label — synchronous, no API call
  const moduleLabel = useModuleLabel(module);

  const [image, setImage] = useState<any>(null);
  const [openSelect, setOpenSelect] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showDate, setShowDate] = useState<string | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [quickCreateModule, setQuickCreateModule] = useState<string>("");
  const [quickCreateField, setQuickCreateField] = useState<string>("");
  const [showQuickCreate, setShowQuickCreate] = useState(false);

  useEffect(() => {
    loadUsers();
    // ✅ Update navigation header with French label
    navigation.setOptions({ title: `Modifier ${moduleLabel}` });
  }, [module]);

  useEffect(() => {
    if (users.length > 0) {
      loadFields();
    }
  }, [users]);

  useEffect(() => {
    const loadImage = async () => {
      const recordId =
        route.params?.recordId ||
        record?.id ||
        record?.crmid ||
        "";

      if (!recordId) return;

      try {
        const { default: AsyncStorage } = await import("@react-native-async-storage/async-storage");
        const localImg = await AsyncStorage.getItem(`img_local_${recordId}`);
        if (localImg) {
          setImageUri(localImg);
          return;
        }
      } catch (_) {}

      if (record?.imagename) {
        const img = await fetchImageWithAuth(record.imagename);
        if (img) setImageUri(img);
      }
    };
    loadImage();
  }, [record]);

  const loadUsers = async () => {
    try {
      const res = await getUsersList();
      setUsers(Array.isArray(res) ? res : []);
    } catch (err) {
      console.log("Users error", err);
    }
  };

  const normalize = (str: string) =>
    str.toLowerCase().replace(/\s+/g, " ").trim();

  const stripHtml = (html: string): string => {
    if (!html || !html.includes("<")) return html;
    // Extraire les titres des pills de référence (<div title="...">)
    const titles = [...html.matchAll(/title="([^"]+)"/g)].map(m => m[1]);
    if (titles.length > 0) return titles.join(", ");
    // Sinon supprimer toutes les balises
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
      if (!allFields || !Array.isArray(allFields)) {
        setFields([]);
        return;
      }
      setFields(allFields);

      const initial: any = {};
      allFields.forEach((f: any) => {
        const existingValue = record?.[f.name];
        if (existingValue !== undefined && existingValue !== null) {
          if (typeof existingValue === "object" && !Array.isArray(existingValue)) {
            if (existingValue.value !== undefined) {
              const rawStr = String(existingValue.value || "");
              initial[f.name] = rawStr.includes("<") ? stripHtml(rawStr) : rawStr;
              if (existingValue.raw) {
                initial[`${f.name}_label`] =
                  extractLabel(existingValue.raw) || rawStr;
              }
            } else {
              initial[f.name] = "";
            }
          } else {
            let strVal = String(existingValue);

            // Nettoyer progression HTML
            if (f.name === "progress" || f.name === "progression") {
              const match = strVal.match(/(\d+(\.\d+)?)\s*%/);
              strVal = match ? match[1] : "";
            }

            // Stripper le HTML de toute valeur string qui contient des balises
            if (strVal.includes("<")) {
              strVal = stripHtml(strVal);
            }

            if (
              (f.uitype === 53 || f.uitype === 52 || f.type === "owner") &&
              users.length > 0
            ) {
              const cleanValue = normalize(strVal);
              const foundUser = users.find((u) => {
                const label = normalize(u.recordLabel);
                if (label === cleanValue) return true;
                const reversed = label.split(" ").reverse().join(" ");
                if (reversed === cleanValue) return true;
                return false;
              });
              if (foundUser) {
                initial[f.name] = foundUser.id;
                initial[`${f.name}_label`] = foundUser.recordLabel;
              } else {
                initial[f.name] = "";
              }
            } else {
              initial[f.name] = strVal;
            }
          }
        } else {
          initial[f.name] = f.defaultValue || "";
        }
        if (uitypeIs(f, 56) || getFieldComponent(f) === "boolean") {
          initial[f.name] =
            existingValue?.value === "1" || existingValue === "1" ? "1" : "0";
        }
      });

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
      [`${field}_label`]: label !== undefined ? label : prev[`${field}_label`],
    }));
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
    });
    if (!result.canceled) {
      const asset = result.assets[0];
      const file = {
        uri: asset.uri,
        name: "photo.jpg",
        type: "image/jpeg",
      };
      setImage(file);
      setImageUri(asset.uri);
    }
  };

  const handleUploadImage = async (recordId: string): Promise<void> => {
    try {
      if (!image) return;
      console.log("📤 Uploading image for record:", recordId);
      const { localUri } = await uploadImageAPI(module, recordId, image);
      if (localUri) {
        setImageUri(localUri);
        console.log("✅ Image displayed and persisted after upload");
      } else {
        console.log("⚠️ Upload may have failed, keeping local preview");
      }
      setImage(null);
    } catch (err) {
      console.log("Upload image error:", err);
    }
  };

  const handleSave = async () => {
    try {
      const missingFields: string[] = [];
      fields.forEach((field: any) => {
        if ((field.mandatory || field.required) && !form[field.name]) {
          missingFields.push(field.label);
        }
      });

      if (missingFields.length > 0) {
        alert(`Champs obligatoires manquants:\n${missingFields.join("\n")}`);
        return;
      }

      setSaving(true);
      const data: any = {};

      const SKIP_FIELDS = new Set([
        "ticket_no", "sum_time", "sum_time_subordinate",
        "response_range_time", "solution_range_time",
        "idle_range_time", "closing_range_time",
        "response_datetime", "solution_datetime",
        "idle_datetime", "closing_datetime",
        "from_portal", "was_read", "private",
        "shownerid", "parentid", "created_user_id",
        "balance", "payment_balance", "inventorybalance",
        "annual_revenue", "sum_open_orders", "discount",
        "isconvertedfromlead",
      ]);

      Object.keys(form).forEach((key) => {
        if (key === "imagename") return;
        if (key.endsWith("_label")) return;
        if (SKIP_FIELDS.has(key)) return;

        const value = form[key];
       if (value === undefined) return;

if (value === null || value === "") {
  data[key] = ""; // 👈 هذا المهم
  return;
}
        if (typeof value === "string" && value.includes("<div")) return;

        const fieldMeta = fields.find((f: any) => f.name === key);
        if (!fieldMeta) return;

        const isRefField =
          fieldMeta.uitype === 10 ||
          fieldMeta.type === "reference" ||
          fieldMeta.uitype === 52 ||
          fieldMeta.refersTo === "Users";

        if (isRefField) {
          if (!value) return;
          // N'envoyer que des IDs valides : "12345", "19x1", "Accounts:12345"
          // Si c'est un label (ex: "John Doe", "Société XYZ") → on skip
          const isValidId =
            /^\d+(x\d+)?$/.test(String(value)) ||
            /^\w+:\d+(x\d+)?$/.test(String(value));
          if (!isValidId) return;
        }

        // Exclure les valeurs HTML résiduelles et les pourcentages formatés
        if (typeof value === "string" && /<[a-z][\s\S]*>/i.test(value)) return;
        if (typeof value === "string" && /^\d+\.\d+%$/.test(value)) return;
        if (typeof value === "string" && /^\d+\.\d+ \S/.test(value)) return;

        data[key] = value;
      });

      const recordId =
        route.params?.recordId ||
        record?.id ||
        record?.crmid ||
        record?.record_id ||
        "";

      if (!recordId) {
        alert("ID introuvable");
        setSaving(false);
        return;
      }

      await updateRecord(module, recordId, data);

      if (image) {
        await handleUploadImage(recordId);
      }

      alert("Enregistrement modifié avec succès");
      navigation.goBack();
    } catch (err: any) {
      console.log("Update error", err);
      alert("Erreur: " + JSON.stringify(err?.response?.data || err.message));
    } finally {
      setSaving(false);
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

    if (field.name === "imagename" || uitypeIs(field, 69) || type === "image") {
      return (
        <View key={field.name} style={styles.fieldContainer}>
          {renderLabel(field)}
          <TouchableOpacity onPress={pickImage}>
            {imageUri ? (
              <Image
                source={{ uri: imageUri }}
                style={{ width: 120, height: 120, borderRadius: 10 }}
              />
            ) : (
              <View style={[styles.input, { justifyContent: "center", alignItems: "center" }]}>
                <Text style={{ color: "#9CA3AF" }}>📷 Choisir une image</Text>
              </View>
            )}
          </TouchableOpacity>
          {image && (
            <Text style={{ fontSize: 12, color: "#0F766E", marginTop: 4 }}>
              ✓ Nouvelle image sélectionnée — sera enregistrée avec le formulaire
            </Text>
          )}
        </View>
      );
    }

    if (isUserField) {
      const isOpen = openSelect === field.name;
      const filteredUsers = users.filter((u) => u.recordLabel.toLowerCase().includes(search.toLowerCase()));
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
            valueLabel={
              form[`${field.name}_label`] ||
              record?.[`${field.name}_label`] ||
              record?.[field.name]?.label ||
              ""
            }
            onSelect={(id, label) => handleChange(field.name, id, label)}
            onQuickCreate={(mod) => {
              setQuickCreateModule(mod);
              setQuickCreateField(field.name);
              setShowQuickCreate(true);
            }}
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
            onPress={() => handleChange(field.name, null)}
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
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
          {/* ✅ French label from moduleApi mapping */}
          <Text style={styles.title}>Modifier {moduleLabel}</Text>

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
            disabled={saving}
          >
            {saving
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={{ color: "#fff" }}>Enregistrer</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <QuickCreateModal
        visible={showQuickCreate}
        module={quickCreateModule}
        navigation={navigation}
        onClose={() => setShowQuickCreate(false)}
        onCreated={(newId, newLabel) => {
          if (quickCreateField) handleChange(quickCreateField, newId, newLabel);
          setShowQuickCreate(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9FAFB" },
  title: { fontSize: 22, fontWeight: "700", marginTop: 40, marginBottom: 20 },
  fieldContainer: { marginBottom: 18 },
  referenceWrapper: { marginBottom: 18, zIndex: 100, elevation: 100 },
  label: { fontSize: 14, marginBottom: 6, fontWeight: "600" },
  required: { color: "red", fontWeight: "bold" },
  input: { backgroundColor: "#fff", borderRadius: 10, height: 60, paddingHorizontal: 12, borderWidth: 1, borderColor: "#E5E7EB", justifyContent: "center" },
  dropdown: { backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E5E7EB", padding: 14 },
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
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 15,
    borderTopWidth: 1,
    borderColor: "#E5E7EB",
    backgroundColor: "#FFF",
  },
});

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
  input: { backgroundColor: "#F9FAFB", borderRadius: 8, height: 60, paddingHorizontal: 12, borderWidth: 1, borderColor: "#E5E7EB", justifyContent: "center" },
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